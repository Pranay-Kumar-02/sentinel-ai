"""Scam scripts aimed at people in India. All messages here were written for the
tests; measured results on real messages are in docs/eval/scam-india-*.md."""
import time

import pytest

from core import analyzer, scamscripts, textrules
from core.domain import check_typosquatting, is_official


def verdict(text):
    return textrules.assess(text, analyzer.extract_urls(text), analyzer.detect_urgency_language(text),
                            analyzer.detect_impersonation(text), analyzer.detect_prompt_injection(text))


def scripts(text):
    return {f["evidence"]["script"] for f in scamscripts.find(text)}


@pytest.mark.parametrize("text,script", [
    # Digital arrest and parcels with drugs in your name
    ("This is CBI officer Sharma. A money laundering case is registered against your Aadhaar. Stay on video call or you will be arrested.", "digital_arrest"),
    ("FedEx: your parcel to Taiwan had drugs. Mumbai customs has filed an FIR against you. Press 9 to talk to the police.", "digital_arrest"),
    ("Aapke naam par arrest warrant nikla hai. Cyber crime police se abhi video call par baat karein.", "digital_arrest"),
    ("आपके खिलाफ गिरफ्तारी वारंट जारी हुआ है। पुलिस अधिकारी से तुरंत वीडियो कॉल पर संपर्क करें।", "digital_arrest"),
    # UPI: a PIN or QR code never brings money in
    ("You have received Rs 4500 cashback. Enter your UPI PIN to receive the money.", "pin_to_receive"),
    ("Sir maine 2000 bhej diya, QR code scan karo aur paise receive ho jayenge", "pin_to_receive"),
    ("OLX buyer here. Please accept the collect request to get your payment of Rs 8000", "pin_to_receive"),
    # Codes
    ("Bank se bol raha hoon, jo OTP aaya hai wo jaldi batao", "secret_request"),
    ("आपके मोबाइल पर आया ओटीपी तुरंत बताएं", "secret_request"),
    # KYC, SIM, power
    ("Dear customer your SBI YONO account will be blocked today. Update PAN card here http://yono-kyc.example.top", "kyc_threat"),
    ("Aapka Paytm KYC expire ho gaya hai, account band ho jayega. Call kare 9000000001", "kyc_threat"),
    ("प्रिय ग्राहक, आपका बैंक खाता आज बंद हो जाएगा। केवाईसी अपडेट करने के लिए लिंक पर क्लिक करें", "kyc_threat"),
    ("Dear consumer your electricity power will be disconnected tonight 9.30 pm. Contact officer 9000000001", "power_cut"),
    ("Aaj raat bijli kat jayegi, bill update nahi hai. Officer ko call karein 9000000001", "power_cut"),
    # Apps
    ("Traffic challan of Rs 500 is pending. Download RTO_Challan.apk to view", "harmful_app"),
    ("To get your refund please install AnyDesk and share the number", "harmful_app"),
    # Fees and lures
    ("Congratulations! You won Rs 25 lakh in KBC lottery. Pay processing fee Rs 12000 to claim. WhatsApp 9000000001", "prize"),
    ("Part time job: like YouTube videos and earn Rs 3000 daily. Message on Telegram t.me/example", "job"),
    ("Ghar baithe kaam karo, roz 2000 rupaye kamao. WhatsApp karein 9000000001", "job"),
    ("Instant personal loan Rs 200000 approved. Pay Rs 1500 processing fee to release the amount", "quick_loan"),
    ("India Post: your parcel is on hold, address incomplete. Pay Rs 25 redelivery charge http://indpost.example.top", "parcel_fee"),
    ("Income tax refund of Rs 15490 is approved. Click http://itr.example.top to submit the refund request", "money_waiting"),
    ("Hi mom, my phone broke, this is my new number. Please send Rs 5000 on gpay urgently", "family"),
])
def test_scripts_are_recognised_and_flagged(text, script):
    assert script in scripts(text)
    assert verdict(text)["verdict"] in ("SUSPICIOUS", "DANGEROUS")


@pytest.mark.parametrize("text", [
    "Rs 500.00 debited from A/c XX1234 on 12-12 to VPA shop@okbank. Not you? SMS BLOCK 1234 to 567676 or call 18001234567",
    "123456 is your OTP for the payment of Rs 900 at SHOP. Valid for 5 minutes. Do not share it with anyone.",
    "Never share your OTP, UPI PIN or CVV with anyone. The bank never asks for them.",
    "Apna OTP kisi ko na batayein. Bank kabhi OTP nahi mangta.",
    "अपना ओटीपी किसी को न बताएं।",
    "Your KYC has been updated successfully. Thank you for banking with us.",
    "Your KYC is due for periodic update. Please visit your nearest branch with your documents.",
    "Your order is out for delivery. Share OTP 4821 with the delivery agent.",
    "Your electricity bill of Rs 1240 is due on 15 Dec. Pay in the company's app.",
    "Planned maintenance: power supply will be off from 10 am to 1 pm on Sunday.",
    "Police arrested three men in Pune on Tuesday for running a fake call centre, a court was told.",
    "Refund of Rs 799 for your order has been credited to your account.",
    "Your pre-approved loan offer is ready. No processing fee. Check the bank's app.",
    "You won't believe it, we won the match! Call me tonight.",
    "Hi mom, reached the hostel, will call at night",
    "Beware of fraudsters who ask you to install AnyDesk. Do not install any app from a link.",
    "RBI bank.in alert: Rs 50 deducted from wallet. Not you? Report at https://1.hdfc.bank.in/HDFCBK/s/9",
])
def test_genuine_messages_are_not_flagged(text):
    r = verdict(text)
    assert r["verdict"] == "UNKNOWN", [f["title"] for f in r["findings"]]


@pytest.mark.parametrize("text", [
    "Dear customer your PayTm K'Y'C has expired, account will be blocked. Call 9000000001",
    "Dear user your S'I'M K'Y'C is pending, service blocked within 24 hrs. Call 9000000001",
    "Dear SBI user your Y0N0 acc0unt will be bl0cked today, update PAN http://a.example.top",
])
def test_broken_up_words_are_read_and_reported(text):
    assert {"kyc_threat", "disguise"} <= scripts(text)
    assert verdict(text)["verdict"] == "DANGEROUS"


def test_script_findings_carry_reason_and_advice():
    for f in verdict("Dear customer your SBI account is blocked, update KYC http://a.example.top")["findings"]:
        assert f["confidence_reason"] and f["explanation"] and f["recommendation"] and f["entity"]


def test_quotes_are_copied_from_the_message():
    """The page marks a finding by looking its quote up in the message."""
    text = "Dear customer aapka SBI K'Y'C expire ho gaya hai. Account aaj band ho jayega. Call 9000000001 aur OTP batayein."
    quotes = {f["evidence"]["script"]: f["entity"] for f in scamscripts.find(text)}
    assert quotes["kyc_threat"].startswith("band ho") and quotes["secret_request"] == "OTP batayein"
    assert all(q.lower() in text.lower() for q in quotes.values())


def test_helpline_only_when_the_number_is_a_mobile():
    assert "mobile_helpdesk" in scripts("Call SBI customer care 9000000001 now")
    assert "mobile_helpdesk" not in scripts("Call SBI customer care 18001234567 now")


def test_bank_in_names_are_official_but_lookalikes_are_not():
    assert is_official("1.hdfc.bank.in") and is_official("https://incometax.gov.in/refund")
    assert not check_typosquatting("https://1.hdfc.bank.in/x")["is_typosquatting"]
    for fake in ("hdfc.bank.in.example.top", "hdfcbank-in.example", "bank.in.verify.example", "sbi-kyc.com"):
        assert not is_official(fake)


def test_an_official_link_does_not_excuse_asking_for_a_pin():
    assert "pin_to_receive" in {f["evidence"]["script"] for f in scamscripts.find(
        "Enter your UPI PIN to receive the refund, see https://incometax.gov.in", official_links=True)}


@pytest.mark.parametrize("text", ["9" * 100_000, "k.y" * 40_000, "rs 1,1" * 20_000, "electricity " * 9_000, "otp " * 25_000, "a1" * 50_000])
def test_hostile_length_stays_fast(text):
    start = time.perf_counter()
    scamscripts.find(text)
    assert time.perf_counter() - start < 1.5
