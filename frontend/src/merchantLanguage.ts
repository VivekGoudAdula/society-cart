export const merchantLabels = {
  en: { today:'Today', catalogue:'Catalogue', stock:'Stock', rounds:'Incoming rounds', reorder:'Reorder', khata:'Khata', insights:'Insights', daybook:'Daybook', fulfilment:'Fulfilment', history:'History' },
  hi: { today:'आज', catalogue:'सामान सूची', stock:'स्टॉक', rounds:'आए ऑर्डर', reorder:'खरीद सूची', khata:'खाता', insights:'कारोबार', daybook:'रोज़नामचा', fulfilment:'डिलीवरी', history:'पुराने ऑर्डर' },
  te: { today:'ఈ రోజు', catalogue:'సరుకుల జాబితా', stock:'నిల్వ', rounds:'వచ్చిన ఆర్డర్లు', reorder:'కొనుగోలు జాబితా', khata:'ఖాతా', insights:'వ్యాపార వివరాలు', daybook:'రోజువారీ లెక్కలు', fulfilment:'పంపిణీ', history:'పాత ఆర్డర్లు' },
}
export type MerchantPage = keyof typeof merchantLabels.en
export type MerchantLanguage = keyof typeof merchantLabels
export const reminders={
  en:(name:string,sum:number,shop:string)=>`Hello ${name}, your balance at ${shop} is ₹${sum}. Please pay when convenient. Thank you!`,
  hi:(name:string,sum:number,shop:string)=>`नमस्ते ${name}, ${shop} पर आपका ₹${sum} बकाया है। कृपया सुविधानुसार भुगतान करें। धन्यवाद!`,
  te:(name:string,sum:number,shop:string)=>`నమస్కారం ${name}, ${shop} వద్ద మీ బాకీ ₹${sum}. వీలైనప్పుడు చెల్లించండి. ధన్యవాదాలు!`,
}
export const voiceLabels = {
  en:{record:'Dictate',stop:'Stop',opening:'Opening microphone…',processing:'Transcribing…',fallback:'Voice unavailable. Type your entry.'},
  hi:{record:'बोलें',stop:'रोकें',opening:'माइक खुल रहा है…',processing:'आवाज़ लिख रहे हैं…',fallback:'माइक उपलब्ध नहीं है। टाइप करें।'},
  te:{record:'చెప్పండి',stop:'ఆపండి',opening:'మైక్ తెరుస్తున్నాం…',processing:'మాటలను రాస్తున్నాం…',fallback:'మైక్ అందుబాటులో లేదు. టైప్ చేయండి.'},
}
export const khataLabels = {
  en: {
    privateNote: 'Used only by your store for its own records',
    title: 'Khata',
    totalOutstanding: 'Total outstanding',
    storeSettings: 'Store payment settings',
    upiLabel: 'Store UPI ID (name@bank, optional)',
    saveUpi: 'Save UPI ID',
    upiSaved: 'UPI ID saved.',
    remindersDue: 'Reminders due',
    noReminders: 'No reminders due.',
    owesFor: (name: string, amount: string, days: number) =>
      `${name} owes ${amount} for ${days} ${days === 1 ? 'day' : 'days'}`,
    remindedAgo: (days: number) =>
      days === 0 ? 'reminded today' : `reminded ${days} ${days === 1 ? 'day' : 'days'} ago`,
    remind: 'Remind',
    markReminded: 'Mark reminded',
    copyMessage: 'Copy message',
    copiedFor: (name: string) => `Copied message for ${name}.`,
    addPhonePrompt: 'Add a phone number to send a WhatsApp reminder.',
    phoneLabel: 'Phone number',
    savePhone: 'Save phone',
    phoneSaved: 'Phone number saved.',
  },
  hi: {
    privateNote: 'केवल आपकी दुकान के निजी रिकॉर्ड के लिए',
    title: 'खाता',
    totalOutstanding: 'कुल बकाया',
    storeSettings: 'दुकान भुगतान सेटिंग्स',
    upiLabel: 'दुकान UPI ID (name@bank, वैकल्पिक)',
    saveUpi: 'UPI ID सहेजें',
    upiSaved: 'UPI ID सहेजी गई।',
    remindersDue: 'बकाया रिमाइंडर',
    noReminders: 'कोई रिमाइंडर बाकी नहीं है।',
    owesFor: (name: string, amount: string, days: number) =>
      `${name} पर ${days} दिनों से ${amount} बकाया है`,
    remindedAgo: (days: number) =>
      days === 0 ? 'आज याद दिलाया गया' : `${days} दिन पहले याद दिलाया गया`,
    remind: 'याद दिलाएं',
    markReminded: 'याद दिलाया गया लिखें',
    copyMessage: 'संदेश कॉपी करें',
    copiedFor: (name: string) => `${name} के लिए संदेश कॉपी किया गया।`,
    addPhonePrompt: 'WhatsApp रिमाइंडर भेजने के लिए फ़ोन नंबर जोड़ें।',
    phoneLabel: 'फ़ोन नंबर',
    savePhone: 'फ़ोन सहेजें',
    phoneSaved: 'फ़ोन नंबर सहेजा गया।',
  },
  te: {
    privateNote: 'మీ దుకాణం సొంత రికార్డుల కోసం మాత్రమే',
    title: 'ఖాతా',
    totalOutstanding: 'మొత్తం బాకీ',
    storeSettings: 'దుకాణం చెల్లింపు సెట్టింగ్‌లు',
    upiLabel: 'దుకాణం UPI ID (name@bank, ఐచ్ఛికం)',
    saveUpi: 'UPI ID సేవ్ చేయండి',
    upiSaved: 'UPI ID సేవ్ అయింది.',
    remindersDue: 'పంపవలసిన రిమైండర్లు',
    noReminders: 'పంపవలసిన రిమైండర్లు లేవు.',
    owesFor: (name: string, amount: string, days: number) =>
      `${name} ${days} రోజులుగా ${amount} బాకీ ఉన్నారు`,
    remindedAgo: (days: number) =>
      days === 0 ? 'ఈ రోజు గుర్తు చేశారు' : `${days} రోజుల క్రితం గుర్తు చేశారు`,
    remind: 'గుర్తు చేయండి',
    markReminded: 'గుర్తు చేసినట్లు గుర్తించండి',
    copyMessage: 'సंदేశం కాపీ చేయండి',
    copiedFor: (name: string) => `${name} కోసం సందేశం కాపీ అయింది.`,
    addPhonePrompt: 'WhatsApp రిమైండర్ పంపడానికి ఫోన్ నంబర్ జతచేయండి.',
    phoneLabel: 'ఫోన్ నంబర్',
    savePhone: 'నంబర్ సేవ్ చేయండి',
    phoneSaved: 'ఫోన్ నంబర్ సేవ్ అయింది.',
  },
}
