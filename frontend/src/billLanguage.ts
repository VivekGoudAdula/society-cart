import type { Bill, IssuedBill } from './billModel'
import { money } from './round'
import { mobile } from './contacts'

export const words = {
  en: {
    send: 'Send bill',
    bill: 'Bill',
    order: 'Store order',
    flat: 'Flat',
    credit: 'Khata credit',
    payment: 'Khata payment',
    item: 'Item',
    qty: 'Qty',
    rate: 'Rate',
    amount: 'Amount',
    saved: 'Savings',
    total: 'Total',
    due: 'Due',
    paid: 'Paid',
    pending: 'Requested · not charged',
    declined: 'Declined',
    upi: 'Pay by UPI',
    download: 'Download PDF',
    whatsapp: 'Send on WhatsApp',
    copyMessage: 'Copy message',
    email: 'Email PDF',
    confirmEmail: 'Confirm email',
    sending: 'Sending…',
    sent: 'PDF accepted by mail server.',
    failed: 'Email could not be confirmed. Check the recipient and mail settings.',
    emailLink: 'Email link only',
    noSmtp: 'PDF email is not configured. Download the PDF to attach it manually.',
    noPhone: 'No WhatsApp number saved.',
    sharePdf: 'Share PDF',
    contactEmail: 'Email (optional)',
    saveContact: 'Save contact',
    savedContact: 'Contact saved.',
    copy: 'Copy link',
    revoke: 'Revoke link',
    revoked: 'Link revoked. The old link no longer works.',
    copied: 'Copied',
    ready: 'Bill ready',
    choose: 'Choose a bill',
    empty: 'No bills available yet.',
    loading: 'Loading bill…',
    error: 'Could not complete this action. Please try again.',
    missing: 'This bill link is invalid or has been revoked.',
    limit: 'Please wait a minute and try again.',
    back: 'Back',
    hello: 'Hello',
    private: 'Anyone with this link can view this bill. Share it only with the customer.',
  },
  hi: {
    send: 'बिल भेजें',
    bill: 'बिल',
    order: 'दुकान का ऑर्डर',
    flat: 'फ्लैट',
    credit: 'खाते में उधार',
    payment: 'खाते में भुगतान',
    item: 'सामान',
    qty: 'मात्रा',
    rate: 'दर',
    amount: 'राशि',
    saved: 'बचत',
    total: 'कुल',
    due: 'बाकी',
    paid: 'भुगतान',
    pending: 'अनुरोध · राशि नहीं जोड़ी गई',
    declined: 'अस्वीकृत',
    upi: 'UPI से भुगतान करें',
    download: 'PDF डाउनलोड करें',
    whatsapp: 'WhatsApp पर भेजें',
    copyMessage: 'संदेश कॉपी करें',
    email: 'PDF ईमेल करें',
    confirmEmail: 'ईमेल भेजें',
    sending: 'भेज रहे हैं…',
    sent: 'मेल सर्वर ने PDF स्वीकार कर ली।',
    failed: 'ईमेल की पुष्टि नहीं हुई। पता और मेल सेटिंग जाँचें।',
    emailLink: 'सिर्फ लिंक ईमेल करें',
    noSmtp: 'PDF ईमेल की सेटिंग बाकी है। PDF डाउनलोड करके खुद जोड़ें।',
    noPhone: 'WhatsApp नंबर दर्ज नहीं है।',
    sharePdf: 'PDF साझा करें',
    contactEmail: 'ईमेल (वैकल्पिक)',
    saveContact: 'संपर्क सहेजें',
    savedContact: 'संपर्क सहेजा गया।',
    copy: 'लिंक कॉपी करें',
    revoke: 'लिंक बंद करें',
    revoked: 'पुराना लिंक अब नहीं खुलेगा।',
    copied: 'कॉपी हो गया',
    ready: 'बिल तैयार है',
    choose: 'बिल चुनें',
    empty: 'अभी कोई बिल नहीं है।',
    loading: 'बिल खुल रहा है…',
    error: 'यह काम नहीं हो पाया। फिर कोशिश करें।',
    missing: 'यह लिंक गलत है या बंद हो गया है।',
    limit: 'एक मिनट बाद फिर कोशिश करें।',
    back: 'वापस',
    hello: 'नमस्ते',
    private: 'इस लिंक से कोई भी यह बिल देख सकता है। इसे सिर्फ ग्राहक के साथ साझा करें।',
  },
  te: {
    send: 'బిల్లు పంపండి',
    bill: 'బిల్లు',
    order: 'దుకాణం ఆర్డర్',
    flat: 'ఫ్లాట్',
    credit: 'ఖాతాలో అప్పు',
    payment: 'ఖాతా చెల్లింపు',
    item: 'వస్తువు',
    qty: 'పరిమాణం',
    rate: 'ధర',
    amount: 'మొత్తం',
    saved: 'ఆదా',
    total: 'మొత్తం',
    due: 'బాకీ',
    paid: 'చెల్లించినది',
    pending: 'అభ్యర్థన · ధర కలపలేదు',
    declined: 'తిరస్కరించారు',
    upi: 'UPI ద్వారా చెల్లించండి',
    download: 'PDF డౌన్‌లోడ్ చేయండి',
    whatsapp: 'WhatsApp లో పంపండి',
    copyMessage: 'సందేశం కాపీ చేయండి',
    email: 'PDF ఈమెయిల్ చేయండి',
    confirmEmail: 'ఈమెయిల్ పంపండి',
    sending: 'పంపుతున్నాం…',
    sent: 'మెయిల్ సర్వర్ PDF స్వీకరించింది.',
    failed: 'ఈమెయిల్ నిర్ధారణ కాలేదు. చిరునామా, సెట్టింగ్‌లు చూడండి.',
    emailLink: 'లింక్ మాత్రమే పంపండి',
    noSmtp: 'PDF ఈమెయిల్ సెట్టింగ్‌లు లేవు. PDF డౌన్‌లోడ్ చేసి జత చేయండి.',
    noPhone: 'WhatsApp నంబర్ లేదు.',
    sharePdf: 'PDF పంచుకోండి',
    contactEmail: 'ఈమెయిల్ (ఐచ్ఛికం)',
    saveContact: 'వివరాలు సేవ్ చేయండి',
    savedContact: 'వివరాలు సేవ్ అయ్యాయి.',
    copy: 'లింక్ కాపీ చేయండి',
    revoke: 'లింక్ రద్దు చేయండి',
    revoked: 'పాత లింక్ ఇక పని చేయదు.',
    copied: 'కాపీ అయింది',
    ready: 'బిల్లు సిద్ధం',
    choose: 'బిల్లు ఎంచుకోండి',
    empty: 'ఇంకా బిల్లులు లేవు.',
    loading: 'బిల్లు తెరుస్తున్నాం…',
    error: 'పూర్తి చేయలేకపోయాం. మళ్లీ ప్రయత్నించండి.',
    missing: 'లింక్ తప్పు లేదా రద్దు అయింది.',
    limit: 'ఒక నిమిషం తర్వాత మళ్లీ ప్రయత్నించండి.',
    back: 'వెనక్కి',
    hello: 'నమస్కారం',
    private: 'లింక్ ఉన్నవారెవరైనా ఈ బిల్లు చూడగలరు. కస్టమర్‌కు మాత్రమే పంపండి.',
  },
}

export const billDate = (time: number) =>
  new Date(time).toLocaleDateString('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'Asia/Kolkata',
  })
export function printable(b: Bill) {
  const t = words[b.language]
  const customer = [b.name, b.flat && t.flat + ' ' + b.flat].filter(Boolean).join(' · ')
  const lines = b.lines.map((l) => [
    b.entry ? t[b.entry] : l.name + (l.amount === null ? ' · ' + t.pending : ''),
    l.qty,
    l.rate === null ? '—' : money(l.rate),
    l.amount === null ? '—' : money(l.amount),
  ])
  const totals = [
    ...(b.savings > 0 ? [[t.saved, money(b.savings)]] : []),
    [t.total, money(b.total)],
    ...(b.declined
      ? [[t.declined, '—']]
      : [
          [t.paid, money(b.paid)],
          [t.due, money(b.due)],
        ]),
  ]
  const pay =
    b.upi && b.due > 0
      ? 'upi://pay?' +
        new URLSearchParams({ pa: b.upi, pn: b.shop, am: String(b.due), cu: 'INR', tn: b.number })
      : ''
  return { customer, lines, totals, headers: [t.item, t.qty, t.rate, t.amount], pay }
}

export function delivery({ bill: b, token, phone, email }: IssuedBill, origin: string) {
  const t = words[b.language]
  const url = origin + '/b/' + token
  const subject = b.shop + ' · ' + t.bill + ' ' + b.number
  const message = [
    t.hello + ' ' + b.name + ',',
    subject,
    t.total + ' ' + money(b.total),
    b.declined ? t.declined : b.due ? t.due + ' ' + money(b.due) : t.paid + ' ' + money(b.paid),
    url,
  ].join('\n')
  const digits = mobile(phone)
  const whatsapp = digits ? 'https://wa.me/' + digits + '?text=' + encodeURIComponent(message) : ''
  const mail = /^[^@\s?&#]+@[^@\s?&#]+\.[^@\s?&#]+$/.test(email)
    ? 'mailto:' +
      email +
      '?subject=' +
      encodeURIComponent(subject) +
      '&body=' +
      encodeURIComponent(message)
    : ''
  return { url, subject, message, whatsapp, mail }
}
