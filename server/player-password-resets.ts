import type { Express, Request, RequestHandler } from 'express'
import type { PoolClient } from 'pg'
import { randomBytes } from 'node:crypto'
import argon2 from 'argon2'
import { z } from 'zod'
import { DomainError, type Actor } from '../shared/domain.ts'
import { authorize } from './game.ts'
import { transaction, type Pool } from './db.ts'
import { hashSecret } from './sessions.ts'

const resetInput = z.object({
  token: z.string().regex(/^[A-Za-z0-9_-]{43}$/),
  password: z.string().min(12).max(128),
}).strict()
const invalidLink = () => new DomainError('FORBIDDEN', 'This password reset link is unavailable or expired. Ask your DM for a new link.')

async function recoverableAccount(db: PoolClient, campaignId: string, memberId: string): Promise<string | undefined> {
  const account = (await db.query<{ id: string }>(`
    SELECT u.id FROM memberships m JOIN users u ON u.id=m.account_id
     WHERE m.id=$1 AND m.campaign_id=$2 AND m.revoked_at IS NULL AND u.disabled_at IS NULL
     FOR UPDATE OF u`, [memberId, campaignId])).rows[0]
  if (!account) return
  const outside = await db.query(`
    SELECT 1 FROM campaigns WHERE owner_id=$1
    UNION ALL
    SELECT 1 FROM memberships WHERE account_id=$1 AND campaign_id<>$2 AND revoked_at IS NULL
    LIMIT 1`, [account.id, campaignId])
  if (!outside.rowCount) return account.id
}

export function registerPlayerPasswordResets(
  app: Express, pool: Pool, origin: string, requireDM: (req: Request) => Actor,
  limit: RequestHandler, disconnectAccount: (id: string) => void,
) {
  app.post('/api/campaigns/:campaignId/members/:id/password-reset', limit, async (req, res) => {
    const actor = requireDM(req)
    const campaignId = z.uuid().parse(req.params.campaignId), memberId = z.uuid().parse(req.params.id)
    const token = randomBytes(32).toString('base64url')
    await transaction(pool, async db => {
      await db.query('SELECT id FROM campaigns WHERE id=$1 FOR UPDATE', [campaignId])
      await authorize(db, actor, campaignId)
      const accountId = await recoverableAccount(db, campaignId, memberId)
      if (!accountId) throw new DomainError('FORBIDDEN', 'Reset links are available for linked players whose account is used only in this campaign.')
      await db.query(`INSERT INTO player_password_resets (membership_id,account_id,token_hash,expires_at)
        VALUES ($1,$2,$3,now()+interval '30 minutes') ON CONFLICT (membership_id) DO UPDATE
        SET account_id=EXCLUDED.account_id,token_hash=EXCLUDED.token_hash,expires_at=EXCLUDED.expires_at`, [memberId, accountId, hashSecret(token)])
    })
    res.status(201).json({ url: `${origin}/#reset=${token}` })
  })

  app.post('/api/auth/password-reset', limit, async (req, res) => {
    const { token, password } = resetInput.parse(req.body), digest = hashSecret(token)
    const hint = (await pool.query<{ campaign_id: string; membership_id: string }>(`
      SELECT m.campaign_id,r.membership_id FROM player_password_resets r JOIN memberships m ON m.id=r.membership_id
       WHERE r.token_hash=$1 AND r.expires_at>now()`, [digest])).rows[0]
    if (!hint) throw invalidLink()
    const hash = await argon2.hash(password, { type: argon2.argon2id })
    const id = await transaction(pool, async db => {
      await db.query('SELECT id FROM campaigns WHERE id=$1 FOR UPDATE', [hint.campaign_id])
      const accountId = await recoverableAccount(db, hint.campaign_id, hint.membership_id)
      if (!accountId) throw invalidLink()
      const used = await db.query(`DELETE FROM player_password_resets WHERE membership_id=$1 AND account_id=$2
        AND token_hash=$3 AND expires_at>now() RETURNING account_id`, [hint.membership_id, accountId, digest])
      if (!used.rowCount) throw invalidLink()
      await db.query('UPDATE users SET password_hash=$2,auth_version=auth_version+1 WHERE id=$1', [accountId, hash])
      await db.query(`DELETE FROM auth_sessions WHERE data->>'accountId'=$1
        OR (data->'actor'->>'role'='dm' AND data->'actor'->>'id'=$1)`, [accountId])
      return accountId
    })
    disconnectAccount(id)
    res.json({ ok: true })
  })
}
