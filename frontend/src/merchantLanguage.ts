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
