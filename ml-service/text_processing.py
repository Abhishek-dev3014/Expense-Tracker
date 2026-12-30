"""Shared, idempotent text normalization for expense training and inference."""
import re
from hindi import aliases, fold, normalize_phrases

NOISE = re.compile(
    r"\b(?:transaction\s+at|payment\s+to|spent\s+on|order\s+at|"
    r"upi|pos|imps|neft|rtgs|ref(?:erence)?|txn|transfer|inr|rs)\b",
    re.IGNORECASE,
)
# Strip statement prefixes and trailing reference/address fields rather than
# treating an incidental city, street or bank as a merchant or purchased item.
STATEMENT_PREFIX = re.compile(
    r"^\s*(?:\[(?:debit|credit)\]\s*)?"
    r"(?:preapproved payment bill user payment:|preauthorized withdrawal (?:from|to)|"
    r"withdrawal (?:from|to)|paypal inst xfer|pos purchase)?\s*"
)
STATEMENT_SUFFIX = re.compile(
    r"\b(?:web|ppd) id:|#\d+|\b\d+\s+(?:[a-z]+\s+){1,3}(?:st|rd|ave|blvd|ln|ct|pkwy)\b"
)
# A recurring payment method has no bearing on an autorickshaw purchase.
AUTOMATIC_PAYMENT = re.compile(
    r"(?<![\w\u0900-\u0963])(?:(?:auto|ऑटो)[\s-]*(?:debit|pay|डेबिट)|ऑटोपे)(?![\w\u0900-\u0963])"
)
# Bank rails alone do not identify a purchase. Preserve the distinction between
# an explicit processing fee and the principal of a transfer or withdrawal.
FEE = re.compile(r"(?<![\w\u0900-\u0963])(?:fees?|charges?|penalty|surcharge|markup|amc|jurmana|jurmaana|shulk|शुल्क|चार्ज|जुर्माना|फीस)(?![\w\u0900-\u0963])")
RAIL = re.compile(r"\b(?:upi|imps|neft|rtgs|wire|remittance|gateway|bank|बैंक)\b")
ALIASES = aliases({
    "chai": "tea", "nashta": "breakfast", "khana": "food",
    "kirana": "grocery", "sabzi": "vegetables", "sabji": "vegetables",
    "doodh": "milk", "dudh": "milk", "bijli": "electricity",
    "dawai": "medicine", "dawa": "medicine", "kiraya": "rent",
    "autorickshaw": "rickshaw", "ubertrip": "uber", "uberindia": "uber",
    "swiggyinstamart": "instamart", "bima": "insurance", "beema": "insurance",
    "tiffins": "lunch", "cakes": "cake", "resto": "restaurant", "restauran": "restaurant",
    "biriyani": "biryani", "biriyan": "biryani", "biryanis": "biryani",
    "supermark": "supermarket", "supermarke": "supermarket", "hypermarke": "hypermarket",
    "multispecialit": "multispeciality", "pharmaci": "pharmacy", "pharmac": "pharmacy",
    "metrorail": "metro", "cabservices": "cab",
    "shulk": "fee", "daan": "donation", "chanda": "donation", "aata": "atta", "chawal": "rice",
    "kapde": "clothes", "joote": "shoes", "bhada": "rent",
    "tution": "tuition", "tiffin": "lunch", "rashan": "ration",
    "ऑटो": "auto", "चाय": "tea", "किराना": "grocery", "सब्जी": "vegetables",
    "दूध": "milk", "कॉफी": "coffee", "खाना": "food", "लंच": "lunch", "नाश्ता": "breakfast",
    "मेट्रो": "metro", "बस": "bus", "कैब": "cab", "किराया": "rent", "दवा": "medicine",
    "किराये": "rent", "भाड़ा": "rent", "रिक्शा": "rickshaw", "पेट्रोल": "petrol",
    "बिजली": "electricity", "रिचार्ज": "recharge", "बिल": "bill", "फीस": "fees",
    "उबर": "uber", "ओला": "ola", "रैपिडो": "rapido", "रैपीडो": "rapido",
    "ब्लिंकिट": "blinkit", "ज़ोमैटो": "zomato", "जोमैटो": "zomato", "स्विगी": "swiggy",
    "होटल्स": "hotel", "नेटफ्लिक्स": "netflix", "पार्किंग": "parking", "डीजल": "diesel",
    "मेडिकल": "medical", "सर्विस": "service", "फार्मेसी": "pharmacy", "इंश्योरेंस": "insurance",
    "शुल्क": "fee", "बैंक": "bank", "चार्ज": "charge", "बीमा": "insurance",
    "दवाई": "medicine", "डॉक्टर": "doctor", "अस्पताल": "hospital", "दान": "donation",
    "आटा": "atta", "चावल": "rice", "दाल": "dal", "ब्रेड": "bread", "दही": "curd",
    "समोसा": "samosa", "राशन": "ration", "फल": "fruits", "सब्ज़ी": "vegetables",
    "होटल": "hotel", "फ्लाइट": "flight", "ट्रेन": "train", "टिकट": "ticket",
    "कपड़े": "clothes", "जूते": "shoes", "जूतों": "shoes", "मोबाइल": "mobile",
    "फोन": "phone", "लैपटॉप": "laptop", "मूवी": "movie", "सिनेमा": "cinema",
    "स्कूल": "school", "ट्यूशन": "tuition", "पानी": "water", "गैस": "gas",
    "कुत्ते": "dog", "बिल्ली": "cat", "बाल": "hair", "सैलून": "salon",
})
# Python's \w alone breaks Devanagari words at dependent vowels and the virama.
TOKEN = re.compile(r"[\w\u0900-\u0963\u0970-\u097f]+")
LOCAL_RIDES = {"auto", "cab", "bus", "rickshaw", "metro", "taxi", "tempo", "टेम्पो", "टेंपो", "uber", "ola", "rapido"}
INTERCITY = {"train", "flight", "railway", "irctc", "vande"}

# Banks sometimes cut a payee name in the middle of a word. Match the full
# identifying phrase, never a bare prefix like "insta", "res" or "super".
# Keep any item after the merchant so it can override a merchant prior.
MERCHANT_PHRASES = (
    (re.compile(r"\bswiggy\s*instam(?:a(?:r(?:t)?)?)?\b"), "instamart"),
    (re.compile(r"\bixigo\s*(?:trains?|flights?|hotels?)\b"), "ixigo"),
    (re.compile(r"\ble\s+travenues(?:\s+t(?:ech\w*)?)?\b"), "ixigo"),
    (re.compile(r"\bbig\s*tree\s+entert(?:ain\w*)?\b"), "bookmyshow"),
    (re.compile(r"\bbigbasket(?:now|daily)\b"), "bigbasket"),
)


def clean_text(text: str) -> str:
    text = fold(str(text)).casefold().strip()
    text = STATEMENT_PREFIX.sub("", text)
    text = STATEMENT_SUFFIX.split(text, maxsplit=1)[0]
    text = AUTOMATIC_PAYMENT.sub("autopay", text)
    text = re.sub(r"\bsvc\b", "service", text)
    text = re.sub(r"\bbooking[. ]com\b", "bookingcom", text)
    text = re.sub(r"\bh\s*&\s*m\b", "hmfashion", text)
    text = re.sub(r"https?://\S+", " ", text)
    text = re.sub(r"\b([\w.+-]+)@[\w.-]+\b", r"\1", text)
    text = re.sub(r"\b(?:upi|imps|neft|rtgs)\s*[/:-]", " ", text)
    for phrase, name in MERCHANT_PHRASES:
        text = phrase.sub(name, text)
    if FEE.search(text):
        text = RAIL.sub("banking", text)
    text = normalize_phrases(text)
    text = NOISE.sub(" ", text)
    words = [ALIASES.get(t, t) for t in TOKEN.findall(text)
             if not t.isdecimal() and not (len(t) >= 10 and any(c.isdigit() for c in t))]
    # किराया means fare in a ride description, rent in a housing description.
    if LOCAL_RIDES.intersection(words) or ("local" in words and "train" in words):
        words = ["fare" if word == "rent" else word for word in words]
    elif INTERCITY.intersection(words):
        words = ["ticket" if word in {"rent", "fare"} else word for word in words]
    return "auto fare" if words == ["auto"] else " ".join(words)
