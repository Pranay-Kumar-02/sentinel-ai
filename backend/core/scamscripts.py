"""
Scam scripts aimed at people in India: KYC, SIM and power-cut threats, UPI
tricks, "digital arrest", harmful apps, job, loan and lottery fees.

A script is recognised by its parts appearing close together (what is
threatened, what the reader must do, how), not by one keyword: bank alerts,
bills and OTP messages use the same single words. Texts are in English, Hindi
and Hindi written in Latin letters, plus a few verbs from other Indian
languages that are commonly mixed with English.

Scammers break words up to pass filters (K'Y'C, S'IM, Y0N0). `plain()` undoes
that before matching, and the trick itself is reported.

Measured in docs/eval/scam-india-heldout.md. Sources for the wording of
"digital arrest" and UPI rules:
  Ministry of Home Affairs alert, pib.gov.in PRID 2020570
  NPCI UPI Safety Shield, npci.org.in/what-we-do/upi/upi-safety-shield
"""
from __future__ import annotations

import re
import unicodedata

MAX_LENGTH = 6000
REPORT = "If you already paid or shared details, call 1930 (India's cyber fraud helpline) at once."


def rx(latin: str, hindi: str = "") -> re.Pattern:
    """Latin words start at a word boundary; Hindi has no reliable one in `re`."""
    return re.compile(rf"\b(?:{latin})" + (rf"|(?:{hindi})" if hindi else ""))


# ── Undoing disguises ────────────────────────────────────────────────────────
_URL = re.compile(r"(?:https?://|www\.)\S+|\b(?:bit\.ly|tinyurl\.com|cutt\.ly|rb\.gy|t\.me|wa\.me|is\.gd)/\S+")
_PHONE = re.compile(r"(?<![\w.])\+?\d(?:[\s-]?\d){9,12}(?!\w)")
_GAP = r"[\s.,:_'’‘`\"“”*~()\-]{0,2}"
_DISGUISED = ("kyc", "sim", "sbi", "pan", "paytm", "pytm", "yono", "hdfc", "icici", "upi", "otp", "phonepe", "airtel",
              "account", "electricity", "blocked", "netbanking", "documents")
_SPREAD = [(w, re.compile(rf"(?<![^\W\d_])(?<!['’])(e?){_GAP.join(w)}(?![^\W\d_])")) for w in _DISGUISED]
_HIDING_MARKS = re.compile(r"[^\W\d_]['’‘`\"“”*,_~()]{1,2}[^\W\d_]")
_VOCABULARY = frozenset(_DISGUISED) | {"from", "today", "block", "bank", "customer", "suspended", "office", "closed"}
_LEET = str.maketrans("01345@", "oleasa")
_LEET_WORD = re.compile(r"\b(?=[a-z\d@]*[a-z])(?=[a-z\d@]*[\d@])[a-z\d@]{3,14}\b")
_ELECTRICITY = re.compile(r"\bele?c?tr?i[ct]?r?i?c?i?t\w*(?: ?['’]?[iy]{1,2}\b)?")


def plain(text: str) -> tuple[str, list[str]]:
    """Lower-case text with links and numbers as LINK and PHONE, and the disguised words that were found."""
    t = unicodedata.normalize("NFKC", text[:MAX_LENGTH]).lower()
    t = _PHONE.sub(" PHONE ", _URL.sub(" LINK ", t))
    hidden: list[str] = []

    def unleet(m: re.Match) -> str:
        for word in (m.group(0).translate(_LEET), re.sub(r"[\d@]", "", m.group(0))):
            if word in _VOCABULARY and word != "kyc" or word == "kyc" and m.group(0)[-1] == "c":
                hidden.append(m.group(0))
                return word
        return m.group(0)

    t = _LEET_WORD.sub(unleet, t)
    for word, pattern in _SPREAD:
        def join(m: re.Match, word: str = word) -> str:
            if _HIDING_MARKS.search(m.group(0)):
                hidden.append(m.group(0))
            return m.group(1) + word
        t = pattern.sub(join, t)
    t = re.sub(r"(?<=[^\W\d_])['’‘`](?=[^\W\d_])", "", t)
    t = _ELECTRICITY.sub("electricity", t)
    return re.sub(r"[ \t_]+", " ", t), list(dict.fromkeys(hidden))


# ── Parts of a script ────────────────────────────────────────────────────────
_YOU = rx(r"you|ur\b|u\b|aap|apk[aeio]\b|tum|tera|teri|apn[ai]|apla|aapl|unga|mee\b|dear|customer|user\b", r"आप|प्रिय|तुम")
_ACCOUNT = rx(
    r"account|acc?t?\b|a/ ?c|bank|net ?banking|natbanking|wallet|debit ?card|credit ?card|atm|card|yono|e?kyc|sim\b|paytm|pytm|"
    r"phonepe|patym|jio|airtel|bsnl|vodafone|vi\b|mobile (?:no|number)|number|service|upi|fastag|khata|outgoing|line\b|connection",
    r"खाता|खाते|अकाउंट|कार्ड|सिम|केवाईसी|सेवा|बैंक|नंबर")
# "To block your card, SMS BLOCK ..." is advice in genuine alerts, so a stop word after "to" or "sms" does not count.
_STOP = re.compile(
    r"(?<!to )(?<!sms )(?<!to temporarily )\b(?:(?:block|blokc|bloc)(?:ed|ing)?\b(?! ?\+|(?: \w+){0,2} \d{4}\b| cc\b| dc\b| upi\b)|suspend\w*|"
    r"d[ea]? ?-?activ\w*|disabl\w+|clos(?:e|ed|ing)\b|freeze|frozen|terminat\w+|discontinu\w+|stopped|disconnect\w*|"
    r"inactive|not (?:be )?work|w[ie]ll hold|(?:been|be|is) (?:put )?(?:on )?hold|band[h]? (?:ho|hone|kar|hoil|honyap|avu)|bandho? ho|"
    r"lock ho|cancel(?:led)? (?:ho|today|in\b))|"
    r"बंद|ब्लॉक|निलंबित|सस्पेंड|फ्रीज")
_LAPSE = rx(r"expir\w*|pending|incomplete|not (?:been )?(?:up ?dat\w*|verif\w*|complet\w*)|overdue|lapsed|re-?verif\w*|"
            r"(?:verification|kyc) (?:has )?(?:been )?failed", r"लंबित|अधूरा|समाप्त")
_PAPERS = rx(r"e?kycc?(?:i+)?\b|kcy\b|d[co]{1,2}u?ments?\b|pan ?(?:card|no|number|details)?\b|pancard|aadhaa?r|adhar|documents?\b|verification",
             r"केवाईसी|आधार|aadhaar|पैन|दस्तावेज")
_ID_PAPERS = rx(r"e?kycc?(?:i+)?\b|pan ?(?:card|no|number|details)\b|pancard|aadhaa?r|adhar", r"केवाईसी|आधार|पैन")
_UPDATE = rx(r"up ?-?dat\w*|verif\w*|complet\w*|submit|upload|re-?activ\w*|link kar|purna kar|renew|resume|activate|"
             r"open (?:the|your)|opan|provide", r"अपडेट|सत्यापि|वेरिफाई|पूरा")
_LINK = rx(r"LINK|click|link|website|visit below|log ?in", r"लिंक|क्लिक")
_FOLLOW = rx(r"LINK|click|link below|below link|(?:the|this|on) link", r"लिंक|क्लिक")
_CALL = rx(r"PHONE|call|contact|contect|whats ?app|wasap|customer care|help ?line|office|officer|sampark|enquiry|jogajog|"
           r"ph\b", r"कॉल|संपर्क|सम्पर्क|व्हाट्सएप")
_SOON = rx(r"today|some ?time|tonight|to night|immedia\w+|within|24 ?h|hours?|hrs?|asap|urgent\w*|soon|now|aaj|aj\b|abhi|turant|jaldi|"
           r"lagech|lavkar|udane|taratari|eeroju|ajke|raat|ratri", r"आज|तुरंत|अभी|जल्द|घंटे")
_BRANCH = rx(r"(?:nearest|home|your|bank|base) branch|branch (?:mein|me|madhe|la|e)\b|seva kendra", r"शाखा|ब्रांच")
_ADVICE = rx(r"fraudster|scamster|beware|never (?:ask|call|request|click|install|download|share)|do not (?:click|install|download|respond)|"
             r"dont (?:click|install|download|respond)|click (?:korben|karu|kar\w*|cheyyakandi) na\w*|be (?:alert|cautious|careful)|stay (?:safe|alert)|awareness", r"सतर्क रह|धोखाधड़ी|फ्रॉडस्टर")
_DONE = rx(r"successful\w*|as (?:per your|requested)|on your request|has been (?:activated|processed|approved)|commercial communication|"
           r"dnd\b|preferences|(?:is|status:?) (?:now )?(?:complete|verified)|(?:purna|poorn|complete|update) (?:zal[ei]|jhal[ei]|ho gay[ai]|hoyeche)")

_POWER = rx(r"electricity|electric meter|bijli|light bill|power|current (?:bill|pending|cut)|supply|mseb|bses|tneb|discom", r"बिजली")
_CUT = rx(r"disc?con+e?c?t\w*|cut\b|shut ?-?(?:down|off)|(?:keep|restore) (?:the )?power|kaa?t\b|kati|kete|band\b|todnyat", r"काट|कट |बंद|डिस्कनेक्ट")
_POWER_ASK = rx(r"officer|call|contact|sampark|PHONE|not (?:been )?up ?dat\w*|update nahi|update zala|update kele", r"संपर्क|कॉल|अपडेट नहीं|ऑफिसर|officer")
_TONIGHT = rx(r"tonight|to night|aaj|ajke|ratri|eeroju|today|immediate\w*", r"आज|तुरंत")

_AUTHORITY = rx(r"police|cbi\b|customs?\b|narcotics?|ncb\b|enforcement directorate|ed officer|trai\b|telecom (?:department|regulatory)|"
                r"cyber ?(?:crime|cell)|crime branch|supreme court|high court|court|judge|interpol|rbi\b|income tax", r"पुलिस|सीबीआई|कस्टम|अदालत|कोर्ट|साइबर")
_ACCUSED = rx(r"arrest|warrant|f\.?i\.?r\b|money launder\w*|drugs?|contraband|narcotic|illegal|(?:legal )?case (?:has been |is |was )?(?:registered|filed|booked|darj)|"
              r"criminal|giraftar", r"गिरफ्तार|वारंट|अवैध|ड्रग्स|मामला दर्ज|केस दर्ज|एफआईआर|मनी लॉन्ड्रिंग")
_AIMED = rx(r"you\b|your|aap|tumh|dear", r"आप")
_ARREST_ASK = rx(r"video|skype|zoom|whats ?app|call|contact|PHONE|LINK|press \d|pay|transfer|deposit|settle|fine|clearance|verif\w*|sampark|"
                 r"do not (?:tell|disconnect|cut)|appear", r"वीडियो|कॉल|संपर्क|भुगतान|जमा")

_LATE_FEE = re.compile(r"\blate (?:payment )?(?:fees?|charges?)|लेट फीस")
_AMOUNT = r"(?:(?:rs|inr|₹|£|\$)\.? ?-?\d[\d,.]{0,14}|(?<![\d,.])\d[\d,.]{0,14} ?(?:/-|rs\b|inr\b|₹|rupees?|rupa\w*|taka|lakhs?|lacs?|crores?|thousand|k\b|hazaa?r))"
_FEE = re.compile(
    r"\b(?:pay|pa?yment|jama|transfer|deposit|send|bhej\w*|bhar\w*|katt?i|kattu|pampi\w*|submit)\b[^.!?\n]{0,60}\b(?:fees?|charges?|tax(?:es)?|gst|deposit|duty|penalty)\b"
    r"|\b(?:registration|reg\w*tion|processing|joining|security|verification|service|clearance|delivery|advance|insurance|gst|customs?|import|dispatch|"
    r"re-?delivery|uniform|training)[\w -]{0,24}?(?:fees?|charges?|deposit|duty|tax|voucher)\b[^.!?\n]{0,50}(?:" + _AMOUNT + r"|\bpay\w*|bhar|jama|lagel|transfer|send|company account)"
    r"|" + _AMOUNT + r"[^.!?\n]{0,40}\b(?:fees?|charges?|deposit)\b"
    r"|\b(?:small|advance|chhota|activation|upfront)\b[^.!?\n]{0,25}\bfees?\b"
    r"|(?:चार्ज|शुल्क|फीस|डिपॉजिट|डिपोजिट)")
_NO_FEE = re.compile(r"\b(?:no|zero|nil|without|waive\w*|free of|bina|koi|kono|0) (?:any |hidden |upfront |advance |processing |joining |registration |annual ){0,3}(?:fees?|charges?|deposit)|कोई डिपोजिट नहीं")

_PRIZE = rx(r"prize|lottery|lucky ?(?:draw|winner|customer|number)|kbc\b|crorepati|winners?\b|you (?:have )?won\b|you win|jackpot|inaa?m|jeet|"
            r"lottery lagi|won (?:a|the|rs)|vizhundh|bumper|gift", r"इनाम|लॉटरी|ईनाम|जीत|लकी ड्रा")
_PRIZE_STRONG = rx(r"lottery|lucky ?(?:draw|winner)|kbc\b|crorepati|jackpot|you (?:have )?won\b|first prize|safari|xuv|nexon|dzire|scorpio|\d+ ?(?:crores?|lakhs?|lacs?)",
                   r"लॉटरी|लकी ड्रा|जीत चुके|\d+ ?लाख")
_CLAIM = rx(r"claim|verif\w*|bank\w* details|ifsc|pathate|use panni|fees?\b|LINK|PHONE|contact|call|whats ?app|click|collect|registration|email|send your|t\.me", r"संपर्क|कॉल|क्लिक|व्हाट्सएप")

_WORK = rx(r"part ?-?time|work ?-? ?from ?-? ?home|ghar bait\w*|online (?:job|work|earning)|typing job|data entry|freelance|"
           r"job|jobs|hiring|recruit\w*|vacanc\w*|rating (?:job|executive)|(?:like|likes?) (?:karo|kar|panni|korar|and subscribe|aur subscribe)|"
           r"like kara|review (?:dela|karo|kara)|gharbas\w*|gharun|youtube|daily tasks?|simple (?:task|kaam)|extra income|housewi\w+", r"नौकरी|घर बैठे|टास्क|काम के लिए|जॉब")
_PAY_RATE = re.compile(
    r"(?:daily|per day|a day|/ ?day|/ ?hour|per hour|roz|ro+j\w*|din|naal\w*|weekly|monthly|per month|दिन|रोज|कमा)[^.!?\n]{0,45}" + _AMOUNT +
    r"|" + _AMOUNT + r"[^.!?\n]{0,45}(?:daily|per day|a day|/ ?day|/ ?hour|per hour|roz\b|weekly|monthly|income|kama|earn|दिन|रोज|कमा)"
    r"|\b(?:daily|earn|kama\w*|income)\b[^.!?\n]{0,20}\d{3,6}")
_CHAT = rx(r"whats ?app|wasap|telegram|wa\.me|t\.me|LINK|PHONE|contact|join|msg|message|call|apply|register", r"व्हाट्सएप|संपर्क|कॉल|आवेदन")

_LOAN = rx(r"loans?\b|cash (?:credit|thevai)|emergency cash", r"लोन|ऋण|कर्ज")
_EASY = rx(r"no docs|no cibil|without pan|accepted|approv\w*|sanction\w*|instant\w*|turant|pre ?-?approv\w*|no documents?|without documents?|bina (?:koi )?(?:document|kagaz)\w*|"
           r"bina|release|cibil|credit score|mil (?:jayega|raha|sakta)|ready", r"प्री|मंजूर|तुरंत|बिना|अप्रूव")
_GET_APP = rx(r"(?:download|install|open)\w*", r"डाउनलोड|इंस्टॉल")

_NO_CHECKS = re.compile(r"\bbina (?:koi )?(?:document|kagaz)|\bno (?:docs|documents?|cibil)|\bwithout (?:pan|documents?)|बिना (?:कोई )?(?:डॉक्यूमेंट|कागज)")
_LOAN_STATUS = re.compile(r"\bloan amount\b[^!?\n]{0,60}\b(?:approved|accepted|sanction\w*|ready)\b[^\n]{0,30}\bcheck\b|\bloan request has been accepted\b|"
                          r"\brs\.? ?\d[\d,.]* is ready to sanction")
_SECRET = r"(?:\b(?:otps?|one time password|verification code|upi pin|atm pin|m?pin|cvv|password)\b|ओटीपी|पिन|सीवीवी)"
_ASK_AFTER = (r"(?:bhej\w*|bata\w*|share\w*|sang\w*|bol\w*|de ?do|dijiye|dena|daa?l\w*|(?:enter|type) (?:kar|kor|pann|chey)|likh\w*|pampi\w*|ivv\w*|chepp?\w*|soll\w*|"
              r"kud\w*|anupp?u\w*|forward|chahiye|enter chesi|डाल|बता|भेज|साझा|लिख|चाहिए|आवश्यक)")
_ASKS_SECRET = re.compile(_SECRET + r"[^.!?\n।]{0,45}?" + _ASK_AFTER +
                          r"|\b(?:share|send|tell|give (?!you\b)|forward|reply with|provide|enter|confirm|submit)\b[^.!?\n।]{0,40}" + _SECRET +
                          r"|(?:नीचे|below)[^.!?\n।]{0,12}" + _SECRET)
_REFUSES = re.compile(r"\b(?:never|not|dont|do not|no one|anyone|any one|na\b|naa\b|mat\b|nahi\w*|nako|kisi|koi bhi|evari\w*|yaar\w*|kauke|kaunala\w*|"
                      r"konalahi|cheyyakandi|vendam|wont|without)|न करें|मत |नहीं|किसी")
_CODE_USE = re.compile(r"\b(?:is your|is the|use|valid (?:for|till)|expires? in|delivery (?:agent|boy|partner|executive|otp|code)|rider|driver|captain|"
                       r"wish ?master|with (?:the |our )?(?:agent|delivery))\b")

_CODE_PUSH = re.compile(r"\b(?:verif\w*|confirm|cancel|use|enter)\b[^.!?\n]{0,25}\botp\b ?:?-? ?\d{4,8}|\botp\b ?:?-? ?\d{4,8}[^.!?\n]{0,30}\b(?:verif\w*|confirm|cancel)|"
                        r"\botp\b ?\d{4,8}[^.!?\n।]{0,20}(?:दर्ज|डाल|आवश्यक|चाहिए)")
_CODE_PRESSURE = rx(r"to avoid|warna|otherwise|or reply|PHONE|LINK|prize|loan", r"नहीं तो|वरना|रद्द")
_SEND_ID = re.compile(r"\b(?:share|send|bhej\w*|pathva|forward|mail)\b[^.!?\n]{0,45}\b(?:pan(?: ?card)?|aadhaa?r|adhar|bank(?:ing)? details|ifsc|account (?:no|number)|cancelled cheque|a/c no)\b|"
                      r"\b(?:pan(?: ?card)?|aadhaa?r|bank(?:ing)? details|ifsc)\b[^.!?\n]{0,25}\b(?:share kar|bhej|pathva|send me)")
_FREE = re.compile(r"\b(?:giving|gives|announc\w*|offer\w*)\b[^!?\n]{0,50}\bfree\b[^!?\n]{0,40}(?:data|recharge|\dgb|\d ?gb|calls)|\bfree\b[^!?\n]{0,30}\brecharge\b")
_RECEIVE = rx(r"receiv\w*|get (?:your |the )?(?:money|cashback|refund|rs|₹|payment)|to (?:claim|collect)|cashback|refund|credit(?:ed)? (?:ho|hoga|to your|in your)|"
              r"paane|pane ke|milega|milenge|prapt|reward", r"प्राप्त|पाने|मिलेगा|कैशबैक|रिफंड")
_PIN_OR_QR = re.compile(r"\b(?:enter|put|type|daa?l\w*|dalein|use)\b[^.!?\n]{0,30}\b(?:upi ?)?m?pin\b|\b(?:upi ?)?m?pin\b[^.!?\n]{0,20}\b(?:enter|daa?l\w*|dalein)\b|"
                        r"\bscan\b[^.!?\n]{0,30}\b(?:qr|code)\b|\b(?:qr|code)\b[^.!?\n]{0,20}\bscan\b|"
                        r"\b(?:accept|approve|click pay on)\b[^.!?\n]{0,30}\b(?:collect |payment |upi )?request\b|(?:यूपीआई )?पिन[^.!?\n।]{0,20}(?:डाल|दर्ज)")

_BAD_APP = re.compile(r"[\w)\]-]{0,40}\.?\bapk\b|\b(?:any ?desk|team ?viewer|quick ?support|rust ?desk|air ?droid)\b|"
                      r"\b(?:download|install)\w*\b[^.!?\n]{0,30}\b(?:kyc|support|help|challan|bank|pan|update) ?(?:app|application)\b")

_POINTS = rx(r"(?:reward|redeem|bonus|credit card)? ?points?\b", r"रिवॉर्ड|पॉइंट")
_REDEEM = rx(r"redeem|cash|worth|value", r"रिडीम")

_PARCEL = rx(r"parcel|courier|shipment|shippment|package|consignment|speed ?post|india ?post|fedex|dtdc|dhl|blue ?dart|delhivery|customs|order|delivery",
             r"पार्सल|शिपमेंट|कूरियर|कस्टम|पैकेज")
_STUCK = rx(r"customs?|address|hold|held|stuck|delay\w*|issue|missing|detained|pending|fail\w*|incomplete|mismatch|unpaid|return(?:ed)? to sender|re-?deliver\w*|re-?schedul\w*|could not|unable|clearance",
            r"कस्टम|पता|रोक|जमा|अधूरा")

_PAY_SUM = re.compile(r"\b(?:pay|bhej\w*|pampi|clear)\b[^.!?\n]{0,25}" + _AMOUNT + r"|" + _AMOUNT + r"[^!?\n]{0,45}\b(?:pay\w*|required)\b|" + _AMOUNT + r"[^!?\n]{0,20}(?:का भुगतान|जमा)")
_BAIT = re.compile(
    _AMOUNT + r"[^!?\n]{0,70}\b(?:can be (?:successfully )?(?:credited|transferred)|withdraw|claim|bonus account|demat account[^!?\n]{0,5}check|check now|"
    r"register now|enter your details|confirm now)\b"
    r"|\b(?:withdraw|claim|collect)\b[^.!?\n]{0,40}(?:" + _AMOUNT + r"|\bcash\b|\bnow\b)"
    r"|\bcredited with " + _AMOUNT + r"[^!?\n]{0,20}\benter\b")
_BAIT_ACT = rx(r"LINK|click|enter your|check|login|PHONE|whats ?app|register")
_REFUND_TAX = re.compile(r"(?:income ?~? ?tax|\bitr?\b|tax)[^!?\n]{0,90}\brefund|refund[^!?\n]{0,60}(?:income ?tax|\btax\b)")
_REFUND_ACT = rx(r"click|LINK|verif\w*|submit|formal request|correct|link below|claim")
_KYC_CASHBACK = re.compile(r"\bkyc\b[^!?\n]{0,60}\bcash ?back\b|\bverification\b[^!?\n]{0,60}\bcash ?back\b")

_FORTUNE = rx(r"invest\w*|donat\w*|inherit\w*|(?:unclaimed|abandoned|my|the|your) funds?|beneficiary|next of kin|business (?:proposal|to discuss|deal)|"
              r"transfer (?:£|\$|rs|the|\d)|late husband|compensation")
_FORTUNE_ASK = re.compile(r"(?:e-?mail|contact|reply|write|revert|send (?:your |me )?(?:name|details))[^!?\n]{0,60}(?:@|:)|name/mobile")
_FORTUNE_WHO = rx(r"mrs?\b|barrister|widow|million|crores?|pounds|dollars|governor|united nations|foreign|£|\$|usd|gbp|company|co\b")

_FAMILY = rx(r"hi mu?o?m|hello mu?o?m|hey mu?o?m|hi dad|mumm?[yi]|papa|beta\b|bhaiya|didi|uncle|aunty|your (?:son|daughter|brother)|aapk[ae] (?:bet[aei]|bhai)|its me",
             r"मम्मी|पापा|बेटा|आपका बेटा|आपकी बेटी")
_TROUBLE = rx(r"new (?:number|phone)|lost my phone|phone (?:is )?(?:broke\w*|lost|kho|toot)|accident|hospital|police station|emergency|stuck", r"एक्सीडेंट|अस्पताल|नया नंबर|दुर्घटना")
_MONEY_NOW = rx(r"money|send|transfer|gpay|google pay|phonepe|paytm|upi|paise|paisa|" + _AMOUNT + r"|whats ?app|text me", r"पैसे|भेज")

_DESK = re.compile(r"\b(?:customer (?:care|support|service)|help ?line|care no|officer|bank manager|kyc (?:team|department)|electricity (?:office|board)|executive)\b[^\n]{0,70}?"
                   r"(?<![\d\w])(?:\+?91[\s-]?|0)?([6-9]\d{4}[\s-]?\d{5})(?!\d)", re.IGNORECASE)


def _near(text: str, anchor: re.Pattern, *parts: re.Pattern, reach: int = 180) -> str | None:
    """The words around the first anchor that has every part within reach."""
    for m in anchor.finditer(text):
        window = text[max(0, m.start() - reach):m.end() + reach]
        if all(p.search(window) for p in parts):
            return window
    return None


def _show(raw: str, *patterns: re.Pattern) -> str:
    """The words that show the script, exactly as written, so the page can mark them in the message."""
    low = raw.lower()
    for p in patterns:
        m = p.search(low)
        if m and m.end() > m.start():
            rest = re.match(r"\S*(?:[^\S\n]+\S+)?", raw[m.end():m.end() + 30])
            return raw[m.start():m.end() + rest.end()].strip(" .,;:!?\n")[:80]
    return raw.split("\n")[0][:40].strip()


def find(text: str, official_links: bool = False) -> list[dict]:
    """Scam scripts in a message, as keyword arguments for Finding (without source and time).

    official_links: every link goes to a name only its real owner can hold, so
    scripts that work by sending the reader to a fake page do not apply.
    """
    t, hidden = plain(text)
    out: list[dict] = []
    advice = bool(_ADVICE.search(t))
    # Scripts below that end on a fake page use `quiet`; those that need a call, a code or money use `advice`.
    quiet = advice or (official_links and "PHONE" not in t)

    def add(key: str, category: str, title: str, severity: str, confidence: str, why: str, explanation: str,
            recommendation: str, *show: re.Pattern, notes: str = "") -> None:
        out.append(dict(category=category, title=title, entity=_show(text, *show), severity=severity, confidence=confidence,
                        confidence_reason=why, explanation=explanation, recommendation=recommendation,
                        evidence={"script": key}, false_positive_notes=notes))

    reachable = bool(_LINK.search(t) or _CALL.search(t))
    fee = bool(_FEE.search(_LATE_FEE.sub(" ", t))) and not _NO_FEE.search(t)

    # Power cut tonight, call this officer.
    power = _near(t, _POWER, _CUT, _POWER_ASK) or _near(t, _POWER, _CUT, _SOON, rx(r"pay|bill|install", r"भुगतान|बिल"))
    if power and not quiet and not _BRANCH.search(t):
        add("power_cut", "pressure", "Threatens to cut your electricity", "high", "medium",
            "A power-cut threat with a number, link or payment to act on now; matched by pattern.",
            "The message says your power will be cut unless you contact someone or pay now. Scammers use the call to "
            "take a payment or get you to install an app that controls your phone.",
            "Check your bill in your electricity company's own app or on a printed bill. " + REPORT, _CUT, _POWER,
            notes="Real companies also send disconnection notices, but point you to their own office, app or website.")

    # Account, SIM or KYC threat.
    if not power and not quiet and not _BRANCH.search(t):
        about_papers = _near(t, _STOP, _PAPERS, _ACCOUNT) or _near(t, _LAPSE, _PAPERS, _CALL if not _LINK.search(t) else _LINK)
        stop = _near(t, _STOP, _ACCOUNT, _YOU, reach=80)
        asks = reachable or bool(_UPDATE.search(t))
        if about_papers and asks and not _DONE.search(about_papers) and (_UPDATE.search(t) or stop):
            sure = bool(stop) and reachable
            add("kyc_threat", "pressure", "Says you must update KYC or PAN or lose your account", "high" if sure else "medium",
                "medium", "The threat and the document request appear together; matched by pattern, not understood.",
                "The message threatens your account, card or SIM unless you update KYC, PAN or documents through it. "
                "It is the most frequent script among the reported Indian scams Sentinel was tested on.",
                "Do not use the link or number. Update KYC only at a branch or inside the official app. " + REPORT,
                _PAPERS, _STOP,
                notes="Banks do send KYC reminders; genuine ones ask you to visit a branch or use the bank's own app.")
        elif not about_papers and not official_links and _near(t, _ID_PAPERS, _UPDATE, _FOLLOW, _YOU, reach=90) and not _DONE.search(t):
            add("kyc_link", "credential_request", "Asks you to update KYC or PAN through a link", "medium", "medium",
                "The Reserve Bank of India has warned of fraud through KYC links in messages; matched by pattern.",
                "A KYC or PAN link in a message leads to a copy of the bank's page that collects your details.",
                "Do not use the link. Update KYC only at a branch or inside the official app.", _PAPERS,
                notes="Some companies do send KYC links to their own website.")
        elif ((stop and _near(t, _STOP, _ACCOUNT, _YOU, _SOON, reach=110)) or _near(t, rx(r"expir\w*|cancel\w*"), _ACCOUNT, _SOON, rx(r"customer care|help ?line|office|contact"), reach=130)) \
                and asks and not _DONE.search(stop or t):
            add("block_threat", "pressure", "Says your account or service is about to be stopped", "medium", "medium",
                "Threat, deadline and a way to react appear together; matched by pattern, not understood.",
                "Saying that an account, card or number stops soon is meant to make you act before you check.",
                "Open the official app or call the number on your card or bill to see if anything is wrong.",
                _STOP, notes="Genuine providers send such notices for unpaid bills.")

    # "Digital arrest" and parcels with drugs in your name.
    accused = _near(t, _ACCUSED, _AUTHORITY, _ARREST_ASK, reach=260) if _near(t, _ACCUSED, _AIMED, reach=110) else None
    if accused and not advice:
        add("digital_arrest", "impersonation", "Claims the police or a court is after you", "high", "medium",
            "An authority, an accusation and a demand appear together. India's Home Ministry warns of this script.",
            "The message says you are accused of a crime and must call, stay on video or pay. No Indian agency arrests "
            "people over video call or settles a case by money transfer. This is the \"digital arrest\" scam.",
            "Hang up and do not pay. Talk to someone you trust and report it to 1930 or cybercrime.gov.in.",
            _ACCUSED, _AUTHORITY, notes="Real court or police notices are served in person or through official portals.")

    # A PIN or QR code is only for paying.
    receive = _near(t, _PIN_OR_QR, _RECEIVE, reach=120)
    if receive and not advice and not _REFUSES.search(receive):
        add("pin_to_receive", "credential_request", "Asks for your UPI PIN or a scan to receive money", "high", "high",
            "NPCI, which runs UPI, says a PIN is only needed to pay, never to receive.",
            "Entering a UPI PIN, scanning a QR code or approving a request sends money from your account. "
            "You never need any of them to receive money.",
            "Do not enter your PIN, scan or approve. " + REPORT, _PIN_OR_QR)

    # OTP or PIN requested, in any of the languages.
    for m in _ASKS_SECRET.finditer(t):
        around = t[max(0, m.start() - 35):m.end() + 30]
        if not _REFUSES.search(around) and not re.search(r"\bas (?:the |your )?password", around) and not _CODE_USE.search(t[max(0, m.start() - 60):m.end() + 60]):
            add("secret_request", "credential_request", "Asks you to share a secret code or password", "high", "medium",
                "Banks and UPI apps tell customers never to share these; "
                "the phrasing is matched by pattern, not understood.",
                "The message asks for an OTP, PIN, CVV or password. Sharing it lets someone take over your account or payment.",
                "Never share these codes with anyone, including people claiming to be the bank. " + REPORT,
                re.compile(_SECRET), notes="A genuine security notice may say \"never share your OTP\"; read the sentence.")
            break
    else:
        push = _CODE_PUSH.search(t)
        if push and _CODE_PRESSURE.search(t) and not _CODE_USE.search(t) and not re.search(r"\b(?:not|never|dont) share\b", t):
            add("code_push", "credential_request", "Pushes you to confirm with a code", "medium", "medium",
                "A code, a consequence and a link or number appear together; real OTP messages only state the code.",
                "The message wants you to use a code to stop or approve something. That code approves the scammer's own request.",
                "Do not enter or read out the code. " + REPORT, re.compile(r"otp|ओटीपी"))

    if _SEND_ID.search(t) and not advice and not _REFUSES.search(t[max(0, _SEND_ID.search(t).start() - 30):_SEND_ID.search(t).end() + 20]):
        add("send_id", "credential_request", "Asks you to send ID or bank details in a message", "medium", "medium",
            "Matched by pattern; some real offices also ask for documents this way.",
            "PAN, Aadhaar and bank details are enough to open loans or SIM cards in your name.",
            "Do not send them in a chat or SMS. Hand documents over at an office or in an official app.", rx(r"pan|aadhaa?r|bank|ifsc"),
            notes="Employers and agents sometimes ask for documents by message.")

    # Apps from a message, and remote-control apps.
    app = _BAD_APP.search(t)
    if app and not advice and not _REFUSES.search(t[max(0, app.start() - 40):app.start()]):
        add("harmful_app", "malware", "Wants you to install an app from outside the app store", "high", "medium",
            "Genuine banks and offices point to an app store, not to an app file (APK) or a remote-control app.",
            "An app installed from a message can read your OTPs and control your phone.",
            "Do not install it. If you did, switch off mobile data and Wi-Fi, then call your bank from another phone. " + REPORT,
            _BAD_APP)

    prize = _near(t, _PRIZE, _CLAIM, _YOU, reach=220)
    if prize and not quiet and (_PRIZE_STRONG.search(t) or fee):
        add("prize", "lure", "Promises a prize, cash or reward", "high" if fee else "medium", "medium",
            "A prize together with a number, link or fee; lotteries you did not enter do not pay out.",
            "Messages saying you won a lottery, car or KBC prize are scams. "
            + ("The fee or tax asked for first is the money they are after." if fee else "They lead to a \"fee\" or \"tax\" you must pay first."),
            "Do not call, reply or pay anything to claim it. " + REPORT, _PRIZE_STRONG, _PRIZE,
            notes="Contests you actually entered may notify you, without asking for payment or codes.")

    work = _near(t, _WORK, _PAY_RATE, _CHAT, reach=200)
    if work and not advice:
        add("job", "lure", "Offers easy money for simple online work", "high" if fee else "medium", "medium",
            "Daily pay for simple tasks with contact over chat, a link or a phone number; matched by pattern.",
            "Offers of daily pay for likes, ratings or typing are how task scams start: small payouts first, then "
            "\"deposits\" you never get back.",
            "Never pay to get a job, and do not move the conversation to WhatsApp or Telegram. " + REPORT, _WORK, _PAY_RATE,
            notes="Some real recruiters also contact people on WhatsApp.")

    loan = _near(t, _LOAN, _EASY, reach=200)
    if loan and not advice and not work and (fee or _BAD_APP.search(t) or _NO_CHECKS.search(t) or _LOAN_STATUS.search(t)):
        add("quick_loan", "lure", "Offers a quick loan with a fee or no checks", "high" if fee else "medium", "medium",
            "An easy loan together with a fee, an app or \"no documents\"; matched by pattern.",
            "In loan scams the loan never comes: they want a fee first, or an app that copies your contacts and photos "
            "to blackmail you.",
            "Do not pay or install anything. Check that a lender is registered with the RBI. " + REPORT, _LOAN,
            notes="Genuine loan offers mention processing fees too, but deduct them later.")

    points = _near(t, _POINTS, rx(r"expir\w*|last chance", r"समाप्त"), _REDEEM, rx(r"LINK|PHONE|click|call|redeem (?:now|your|direct)|convert|code", r"क्लिक|कॉल"))
    if points and not quiet:
        add("reward_points", "lure", "Reward points \"expiring\": redeem through this link", "medium", "medium",
            "Points, an expiry and a link appear together; banks also promote points, so this is not proof.",
            "Fake reward-point messages lead to a page that asks for card details and an OTP.",
            "Redeem points only inside your bank's app or website.", _POINTS,
            notes="Banks also remind customers about points.")

    parcel = _near(t, _PARCEL, _STUCK, reach=160)
    if parcel and not quiet and not accused and (reachable or fee) and (fee or _PAY_SUM.search(t) or re.search(r"\b(?:update|correct|confirm|sahi)\b[^.!?\n]{0,25}\baddress\b", t)):
        add("parcel_fee", "lure", "Parcel is held until you pay or \"correct\" your address", "high" if (fee or _PAY_SUM.search(t)) and _LINK.search(t) else "medium", "medium",
            "A stuck parcel together with a small fee or an address form; matched by pattern.",
            "The small fee is a way to get your card details, and the address form a way to get your identity.",
            "Look up the parcel on the courier's own website with the number the seller gave you.", _STUCK, _PARCEL,
            notes="Customs duty on real foreign parcels exists; the courier's own site shows it.")

    bait = _BAIT.search(t)
    tax = _REFUND_TAX.search(t)
    if not prize and not quiet and not points and (
            (bait and _BAIT_ACT.search(t[bait.start():bait.end() + 90]) and not _DONE.search(t))
            or (tax and _REFUND_ACT.search(t)) or _KYC_CASHBACK.search(t)):
        add("money_waiting", "lure", "Says money is waiting for you to claim", "medium", "medium",
            "An amount and an instruction to claim, verify or log in appear together; matched by pattern.",
            "Refunds, bonuses and cashback arrive by themselves. Being asked to claim them through a message is a way to "
            "get your bank details.",
            "Do not follow the link. Check refunds on incometax.gov.in or in your bank's app.", re.compile(_AMOUNT), _REFUND_TAX,
            notes="Shops and wallets also advertise cashback.")

    if _FREE.search(t) and re.search(r"LINK|\blink\b|download|click", t) and not quiet and not out:
        add("free_offer", "lure", "Free data or recharge through a link", "medium", "low",
            "Forwarded giveaways look like this; telecom companies also run real offers.",
            "\"Free recharge\" messages usually collect phone numbers, show ads or install an app.",
            "Check offers in your operator's own app.", _FREE, notes="Operators do give free data at times, inside their app.")

    if _near(t, _FORTUNE, _FORTUNE_ASK, _FORTUNE_WHO, reach=260) and not prize and not advice:
        add("fortune", "lure", "A stranger offers money or business by email", "medium", "medium",
            "A large sum or business offer from an unknown person who wants a private reply; matched by pattern.",
            "Offers to invest, donate or share a fund end with fees you must pay first.",
            "Do not reply or send your details.", _FORTUNE)

    if _near(t, _FAMILY, _TROUBLE, _MONEY_NOW, reach=220) and not advice:
        add("family", "impersonation", "Someone claiming to be family needs money or has a new number", "medium", "low",
            "The words fit a well-known scam but also real emergencies.",
            "Scammers write as a child or relative with a new number, then ask for an urgent transfer.",
            "Call the person on the number you already have before sending anything.", _TROUBLE,
            notes="It can be real; one call to the old number settles it.")

    if out and hidden:
        out.append(dict(category="manipulation", title="Key words are broken up to dodge spam filters", entity=", ".join(hidden[:3])[:80],
                        severity="medium", confidence="high",
                        confidence_reason="Companies do not write their own name or KYC with marks inside the word.",
                        explanation="Words such as KYC, SIM or a bank's name are split with marks or digits so that filters miss them.",
                        recommendation="Treat the message as a scam.", evidence={"script": "disguise"}, false_positive_notes=""))

    desk = _DESK.search(text[:MAX_LENGTH])
    if desk and not advice and not re.search(r"\b(?:account|a/c|consumer (?:no|id)|bill|ref|order)\b", desk.group(0)[8:].lower()):
        out.append(dict(category="impersonation", title="\"Customer care\" is an ordinary mobile number", entity=desk.group(1),
                        severity="medium", confidence="medium",
                        confidence_reason="Large Indian banks and companies usually publish 1800, 1860 or short numbers, not a mobile number.",
                        explanation="The number given for customer care or an officer is a normal mobile number that anyone can buy.",
                        recommendation="Use the number printed on your card, bill or in the official app.",
                        evidence={"script": "mobile_helpdesk"},
                        false_positive_notes="Small businesses and local offices do use mobile numbers."))
    return out
