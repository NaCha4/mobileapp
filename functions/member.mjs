// Authorize a verified Firebase token against the matching, active profile.
export async function memberUid(db, user) {
  const guest = user.firebase?.sign_in_provider === 'anonymous'
  if (!guest && (!user.email_verified || !/^[a-z0-9._+-]+@hanyang\.ac\.kr$/.test(user.email || ''))) return null
  const profile = (await db.collection('profiles').doc(user.uid).get()).data()
  if (!profile || profile.deleted) return null
  const valid = guest ? profile.guest === true && profile.verified === false
    : profile.verified === true && !profile.guest
  return valid ? user.uid : null
}
