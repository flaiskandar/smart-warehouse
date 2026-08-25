import jwt from 'jsonwebtoken'
import bcrypt from 'bcryptjs'

export const ROLE_LABELS = {
  admin: 'Manager',
  operator: 'Operator',
  viewer: 'Auditor',
}

export const ROLE_PERMS = {
  admin: ['movement.record', 'movement.reverse', 'inventory.manage', 'zones.manage', 'users.manage'],
  operator: ['movement.record'],
  viewer: [],
}

const JWT_SECRET = process.env.JWT_SECRET || 'swissen-dev-secret-change-me'
const TOKEN_TTL = '12h'

export function signToken(user) {
  return jwt.sign({ sub: user.id, role: user.role, name: user.name }, JWT_SECRET, {
    expiresIn: TOKEN_TTL,
  })
}

export function verifyToken(token) {
  return jwt.verify(token, JWT_SECRET)
}

export function hashPassword(plain) {
  return bcrypt.hashSync(plain, 10)
}

export function comparePassword(plain, hash) {
  return bcrypt.compareSync(plain, hash)
}

export function publicUser(user) {
  return {
    id: user.id,
    username: user.username,
    name: user.name,
    role: user.role,
    active: user.active,
  }
}
