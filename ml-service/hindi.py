"""Reviewed word variants for Indian expense notes, shared by training and inference."""
import re
import unicodedata

# Limit variant folding to known words. Fuzzy matching short arbitrary names
# (especially UPI handles) would let a spelling guess decide the category.
VARIANTS = {
    "tea": "chaay chaai chay चायवाला चायवाले chaiwala chaiwale",
    "food": "khaana bhojan khaane खाने भोजन",
    "breakfast": "naashta nasta नाश्ते नास्ता",
    "restaurant": "रेस्टोरेंट रेस्तरां रेस्टोरेंट्स",
    "dhaba": "ढाबा ढाबे dhabe", "dinner": "डिनर", "canteen": "कैंटीन कैन्टीन",
    "samosa": "समोसे", "golgappe": "गोलगप्पे golgappa", "kachori": "कचौड़ी कचौरी kachauri",
    "chole": "छोले chhole", "kulche": "कुलचे कुलचा kulcha", "thali": "थाली thaali",
    "dosa": "डोसा दोसा", "idli": "इडली", "paratha": "पराठा पराठे parantha parathe",
    "coffee": "कॉफ़ी", "lunch": "टिफिन टिफ़िन",
    "grocery": "किराने kirane kiraana", "ration": "rashaan raashan राशनवाला",
    "vegetables": "सब्जियां सब्जियाँ सब्ज़ियाँ सबजी sabjee sabzee sabjiwale sabziwale sabziwala",
    "milk": "दूधवाला दूधवाले doodhwala doodhwale dudhwala dudhwale",
    "flour": "गेहूँ गेहूं गेहू gehun gehu gehoon", "rice": "chaaval chaawal",
    "dal": "daal दालें", "paneer": "पनीर", "sugar": "चीनी cheeni chini",
    "potatoes": "आलू aloo aalu", "tomatoes": "टमाटर tamatar", "onions": "प्याज प्याज़ pyaz pyaaz",
    "car": "कार गाड़ी गाडी gadi gaadi", "bike": "बाइक मोटरसाइकिल", "scooter": "स्कूटर स्कूटी scooty",
    "auto": "आटो औटो ऑटोवाला ऑटोवाले autowala autowale",
    "rickshaw": "रिक्शे रिक्शेवालों रिकशा riksha rikshaw rikshaa ricksha रिक्शावाले",
    "taxi": "टैक्सी टेक्सी", "petrol": "पेट्रोलियम", "diesel": "डीज़ल",
    "rent": "रेंट किराए किराय किरायें किराया किरायेदार kiraaya kirayaa kiraayaa kiraye kiraya kirya bhaada भाडा भाड़े",
    "house": "मकान मकानों makaan makan", "room": "कमरा कमरे kamra kamre रूम",
    "flat": "फ्लैट फ्लेट फ़्लैट", "landlord": "मकानमालिक", "pg": "पीजी",
    "hostel": "हॉस्टल छात्रावास", "society": "सोसाइटी सोसायटी", "maintenance": "रखरखाव मेंटेनेंस",
    "railway": "रेल रेलगाड़ी रेलवे railgaadi railgadi rail", "flight": "उड़ान हवाई विमान hawai hawaai viman vimaan",
    "local": "लोकल", "train": "ट्रेन", "airport": "एयरपोर्ट",
    "booking": "बुकिंग बुक", "reservation": "आरक्षण आरक्षित", "travel": "यात्रा",
    "shopping": "खरीदारी ख़रीदारी खरीददारी kharidari", "utensils": "बर्तन bartan",
    "bedsheet": "चादर चद्दर चादरें chadar chaadar chaddar", "pillow": "तकिया तकिये takiya",
    "chair": "कुर्सी कुर्सियां कुर्सियाँ kursi kursiya chairs", "table": "मेज़ मेज mez",
    "toys": "खिलौना खिलौने खिलौनों khilona khilone", "curtains": "पर्दे परदे parde",
    "clothes": "कपड़ा कपड़ों कपड़ो कपडो कपडे kapda kapdo kapdon kapde",
    "shoes": "जूता जूते जूतों juta joote joota jooto jute",
    "slippers": "चप्पल चप्पलें chappalein", "tailor": "दर्जी दर्ज़ी darzi",
    "stitching": "सिलाई silai silaai", "saree": "साड़ी साडी saadi", "shirt": "कमीज कमीज़ शर्ट kameez",
    "phone": "फ़ोन fone", "mobile": "मोबाईल", "charger": "चार्जर", "computer": "कंप्यूटर कम्प्यूटर",
    "headphones": "इयरफोन ईयरफोन हेडफोन हेडफ़ोन earphone headphone", "screen": "स्क्रीन",
    "electricity": "बिजली बिजलीवाला bijlee bijali", "bill": "बिलों bil",
    "water": "जल पानी paani pani", "recharge": "रीचार्ज रिचार्ज रिचार्ज़ richarge",
    "cylinder": "सिलेंडर सिलिंडर", "internet": "इंटरनेट", "wifi": "वाईफाई वाइफाइ",
    "movie": "फिल्म फ़िल्म पिक्चर फिल्में pikchar", "cinema": "सिनेमाघर", "music": "संगीत गाने गाना gaane",
    "medicine": "दवाईयां दवाइयां दवाइयाँ दवाइयों दवाएं दवाइयो dava davai dawaa dawaiyan davaiyan dawayi dawaai davaai",
    "doctor": "डाक्टर चिकित्सक chikitsak", "hospital": "अस्पताल अस्पतालों aspatal aspataal",
    "treatment": "इलाज ilaj ilaaj", "diagnostic": "जाँच जांच jaanch janch",
    "dentist": "दंतचिकित्सक", "tooth": "दांत दाँत daant", "vaccine": "टीका teeka tika",
    "school": "विद्यालय vidyalaya", "college": "कॉलेज", "tuition": "ट्यूशन ट्युशन tution",
    "education": "पढ़ाई पढाई padhai padhaai", "textbooks": "किताब किताबें किताबों पुस्तकें किताबे kitaab kitab kitaben kitabein kitaabein",
    "exam": "परीक्षा pariksha", "coaching": "कोचिंग", "hair": "बालों baal baalo baalon",
    "haircut": "कटिंग katwaye katwaya katwa कटवाना कटवाए कटवाये कटवाया", "barber": "नाई naai",
    "beard": "दाढ़ी दाढी dadhi daadhi", "parlour": "पार्लर पार्लरवाली parlor",
    "dog": "कुत्ता कुत्तों kutta kutte doggy डॉगी", "puppy": "पिल्ले पिल्ला pille pilla",
    "cat": "बिल्ली billi", "veterinary": "पशु pashu", "pets": "पालतू paltu paaltu",
    "insurance": "बीमे बीमा बीमें bimaa bime beeme beemaa इंश्योरेंस इन्शुरन्स",
    "policy": "पॉलिसी", "premium": "प्रीमियम", "mediclaim": "मेडिक्लेम", "lic": "एलआईसी",
    "maid": "कामवाली kaamwali kamwali बाई", "plumber": "प्लंबर नल nal", "laundry": "धोबी dhobi",
    "cleaning": "सफाई सफ़ाई safai safaai", "repair": "मरम्मत मरमत marammat maramat",
    "donation": "दान चंदा चन्दा चढ़ावा चढावा chandaa chadhawa daan",
    "atm": "एटीएम", "card": "कार्ड", "penalty": "जुर्माना jurmana jurmaana",
    "account": "खाते खाता khate khata", "fee": "शुल्क shulk", "fees": "फ़ीस फीस feez",
    # Common products and services also spoken using loanwords or native equivalents.
    "sweets": "मिठाई मिठाइयाँ mithai mithaai", "mess": "मेस", "chaat": "चाट",
    "jalebi": "जलेबी", "momos": "मोमो मोमोज मोमोस", "pizza": "पिज्जा पिज़्ज़ा",
    "burger": "बर्गर", "sandwich": "सैंडविच सैण्डविच", "biryani": "बिरयानी बिरियानी biriyani",
    "juice": "जूस रस", "ghee": "घी", "butter": "मक्खन makkhan makhan",
    "coriander": "धनिया dhaniya dhania", "spinach": "पालक palak", "peas": "मटर matar",
    "eggs": "अंडा अंडे अण्डे ande anda", "garlic": "लहसुन lehsun lahsun", "ginger": "अदरक adrak",
    "curd": "dahi", "spices": "मसाले masale", "soap": "साबुन sabun", "detergent": "सर्फ डिटर्जेंट",
    "apples": "सेब seb", "bananas": "केले केला kele kela", "almonds": "बादाम badam badaam",
    "oil": "तेल tel", "mustard": "सरसों sarso sarson", "salt": "नमक namak",
    "puncture": "पंक्चर पंचर पंकचर", "garage": "गैरेज गैराज", "engine": "इंजन",
    "cng": "सीएनजी", "fastag": "फास्टैग फास्टैग़", "toll": "टोल", "ride": "राइड",
    "tatkal": "तत्काल tatkaal", "sleeper": "स्लीपर", "irctc": "आईआरसीटीसी",
    "passport": "पासपोर्ट", "visa": "वीजा", "resort": "रिसॉर्ट रिसोर्ट", "tourism": "पर्यटन",
    "holiday": "छुट्टियां छुट्टियों chhutti chutti", "homestay": "होमस्टे",
    "cooker": "कुकर", "mattress": "गद्दा gadda", "gift": "तोहफा उपहार tohfa uphar uphaar",
    "sofa": "सोफा सोफे", "bottle": "बोतल botal", "bucket": "बाल्टी balti", "umbrella": "छाता chhatri",
    "wardrobe": "अलमारी almari almirah", "bag": "बैग थैला", "purse": "पर्स", "clock": "घड़ी ghadi",
    "jacket": "जैकेट", "coat": "कोट", "kurta": "कुर्ता", "kurti": "कुर्ती", "sweater": "स्वेटर",
    "socks": "मोजे मोज़े moze moje", "uniform": "यूनिफॉर्म वर्दी vardi wardi",
    "jeans": "जींस जीन्स", "pants": "पैंट pant", "blouse": "ब्लाउज", "lehenga": "लहंगा lehnga",
    "speaker": "स्पीकर", "mouse": "माउस माउज़", "keyboard": "कीबोर्ड", "memory": "मेमोरी",
    "television": "टेलीविजन टीवी", "router": "राउटर", "camera": "कैमरा कैमरे", "lens": "लेंस",
    "earbuds": "ईयरबड्स इयरबड्स", "battery": "बैटरी", "cable": "केबल", "monitor": "मॉनिटर",
    "lease": "लीज किरायेदारी", "building": "बिल्डिंग इमारत", "apartment": "अपार्टमेंट",
    "broadband": "ब्रॉडबैंड ब्राडबैंड", "jio": "जियो जिओ", "airtel": "एयरटेल", "sim": "सिम",
    "landline": "लैंडलाइन", "meter": "मीटर", "plan": "प्लान", "data": "डेटा डाटा",
    "youtube": "यूट्यूब यूट्युब", "ott": "ओटीटी", "zoo": "चिड़ियाघर", "museum": "संग्रहालय",
    "theatre": "थिएटर थियेटर नाटक natak", "game": "गेम गेम्स", "video": "वीडियो",
    "clinic": "क्लिनिक दवाखाना दवाखाने", "xray": "एक्सरे", "pills": "गोलियां गोलियाँ",
    "gym": "जिम", "yoga": "योग योगा yog", "physiotherapy": "फिजियोथेरेपी", "ambulance": "एम्बुलेंस एंबुलेंस",
    "teacher": "टीचर शिक्षक अध्यापक", "class": "कक्षा क्लास", "lessons": "सीखने seekhne",
    "university": "विश्वविद्यालय यूनिवर्सिटी", "library": "पुस्तकालय लाइब्रेरी", "course": "पाठ्यक्रम कोर्स",
    "shave": "हजामत शेव hajaamat hajamat", "facial": "फेशियल", "threading": "थ्रेडिंग",
    "eyebrows": "आइब्रो भौंहें भौंहों eyebrow", "waxing": "वैक्सिंग", "nail": "नेल नाखून",
    "pedicure": "पेडिक्योर", "massage": "मालिश मसाज चंपी malish maalish", "beautician": "ब्यूटीशियन",
    "bird": "पक्षी पक्षियों चिड़िया pakshi chidiya", "feed": "दाना दाने daana", "grooming": "ग्रूमिंग",
    "vet": "वेटरिनरी", "term": "टर्म", "renewal": "नवीनीकरण", "loan": "ऋण लोन",
    "plumbing": "प्लंबिंग", "pipe": "पाइप", "wiring": "वायरिंग", "gardener": "माली maali",
    "carpenter": "बढ़ई कारपेंटर", "painting": "पुताई putai putaai", "lock": "ताला",
    "electrician": "इलेक्ट्रीशियन इलेक्ट्रिशियन", "ironing": "इस्त्री istri", "ac": "एसी",
    "relief": "राहत rahat", "fund": "कोष kosh", "contribution": "योगदान yogdan",
    "charity": "जकात zakat zakaat", "withdrawal": "निकासी nikasi nikaasi", "cash": "नकद कैश",
    "cheque": "चेक", "locker": "लॉकर", "debit": "डेबिट", "credit": "क्रेडिट",
}
JOINERS = re.compile("[\u200b-\u200d\ufeff]")

# Collapse whole phrases before individual words. For example, "pani puri"
# is a prepared snack, while "pani ka bill" refers to a water bill.
PHRASES = {
    "golgappe": ("पानी पूरी", "पानी पुरी", "पानीपुरी", "pani puri", "paani puri", "panipuri"),
    "stomach pain": ("पेट दर्द", "पेट का दर्द", "पेट के दर्द", "पेट में दर्द",
                     "pet ka dard", "pet me dard", "pet mein dard", "pet dard", "pait dard"),
    "wifi": ("वाई फाई", "वाइ फाइ", "wi fi"),
    "lic": ("एल आई सी",), "vande bharat": ("वंदे भारत", "वन्दे भारत"),
    "power bank": ("पावर बैंक", "powerbank"), "pen drive": ("पेन ड्राइव", "pendrive"),
    "cheque book": ("चेक बुक", "chequebook"),
    "electrician": ("बिजली मिस्त्री", "बिजली वाले मिस्त्री", "bijli mistri"),
}
PHRASE_MAP = {variant: key for key, variants in PHRASES.items() for variant in variants}
PHRASE_RE = re.compile(
    r"(?<![\w\u0900-\u0963])(?:" + "|".join(map(re.escape, PHRASE_MAP)) + r")(?![\w\u0900-\u0963])"
)


def fold(text):
    # Decomposed nukta and precomposed loan letters share a spelling key.
    return JOINERS.sub("", unicodedata.normalize("NFKC", text)).replace("\u093c", "")


def normalize_phrases(text):
    return PHRASE_RE.sub(lambda match: PHRASE_MAP[match[0]], " ".join(text.split()))


def script_form(text):
    """Identify the scripts present before normalization replaces native words."""
    latin = re.search("[a-zA-Z]", text)
    devanagari = re.search("[\u0904-\u0939\u0958-\u0961]", text)
    if latin and devanagari:
        return "mixed"
    if latin or devanagari:
        return "romanized" if latin else "devanagari"
    raise ValueError("Expected Hindi or Latin letters in a Hindi example")


def aliases(existing):
    result = {}
    for form, key in list(existing.items()) + [
        (word, key) for key, variants in VARIANTS.items() for word in variants.split()
    ]:
        form = fold(form)
        if result.setdefault(form, key) != key:
            raise ValueError(f"Conflicting expense term: {form}")
    return result
