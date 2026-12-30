// Store Indian mobile numbers in one format for login and click-to-chat links.
export function mobile(value: unknown) {
  if (typeof value !== 'string') return ''
  const digits = value.replace(/[\s()-]/g, '').replace(/^(?:\+?91|0091|0)(?=\d{10}$)/, '')
  return /^[6-9]\d{9}$/.test(digits) ? '91' + digits : ''
}

export function billingEmail(value: unknown) {
  if (typeof value !== 'string') return ''
  const email = value.trim().toLowerCase()
  return email.length <= 254 && /^[a-z0-9_+.'%-]+@[a-z0-9.-]+\.[a-z]{2,}$/.test(email) ? email : ''
}
