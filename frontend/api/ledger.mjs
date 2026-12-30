import gateway from './_proxy.mjs'
import { configured, sendBill } from '../server/bill-mail.mjs'

export default function ledger(req, res) {
  return gateway(req, res, { enabled: configured(), send: sendBill })
}
