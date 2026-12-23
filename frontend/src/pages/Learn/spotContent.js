// Example messages for "Real or fake?". `entity` is the exact wording that shows the sign.

const sign = (title, entity, explanation) => ({ id: title, title, entity, explanation, severity: "high" });

export const SPOT = [
    {
        id: 1, from: "+91 98XXX-XXXXX", isPhishing: true,
        content: "Dear Customer, your SBI account will be BLOCKED in 24 hours due to KYC expiry. Update immediately: sbi-kyc-verify.tk/update",
        explanation: "Banks do not send urgent KYC links by SMS. Open the bank's app yourself, or call the number on your card.",
        flags: [
            sign("Suspicious .tk domain", "sbi-kyc-verify.tk/update", "The bank's name is only part of the address. Anyone can register a name like this."),
            sign("Urgency", "BLOCKED in 24 hours", "A short deadline is there to stop you from checking."),
            sign("Generic greeting", "Dear Customer", "Your bank knows your name."),
            sign("Unofficial channel", null, "It came from an ordinary mobile number."),
        ],
    },
    {
        id: 2, from: "notifications@github.com", isPhishing: false, flags: [],
        content: "Your pull request #4521 has been merged into main by reviewer @octocat. View changes on GitHub.",
        explanation: "It comes from GitHub's own domain, there is no hurry, and it asks for nothing. Sender names can be faked, so when in doubt open the site yourself.",
    },
    {
        id: 3, from: "Unknown", isPhishing: true,
        content: "Congratulations! You've won ₹25,00,000 in the Amazon Lucky Draw! Claim now by sharing your bank details and OTP: amazon-prize.tk",
        explanation: "A lottery scam. No real company needs your bank details or a one-time code to pay out a prize.",
        flags: [
            sign("Too good to be true", "Congratulations", "Excitement works like fear: it makes you act before you think."),
            sign("A prize you never entered for", "You've won ₹25,00,000", "You cannot win a draw you did not enter."),
            sign("Asks for bank details and a code", "bank details and OTP", "A one-time code lets someone else sign in or pay as you."),
            sign("Fake domain", "amazon-prize.tk", "This is not Amazon's address."),
        ],
    },
    {
        id: 4, from: "security@accounts.google.com", isPhishing: false, flags: [],
        content: "New sign-in to your Google Account from a Windows device. If this wasn't you, secure your account immediately.",
        explanation: "It comes from Google's own domain, states a fact, and asks for no password. The safe habit is still to open your Google Account yourself instead of following a link.",
    },
    {
        id: 5, from: "+1 555-0199", isPhishing: true,
        content: "This is IRS Officer Williams. You have a pending tax violation. Pay $499 in Amazon gift cards immediately or face arrest.",
        explanation: "No government agency takes gift cards, and none threatens arrest by text message.",
        flags: [
            sign("Pretends to be the government", "IRS Officer Williams", "A name and a title prove nothing."),
            sign("Asks for gift cards", "$499 in Amazon gift cards", "Gift cards are like cash: once the code is read out, the money is gone."),
            sign("Pressure", "immediately", "You are not meant to have time to ask anyone."),
            sign("Threat of arrest", "face arrest", "Fear is the tool. Hang up, and call the agency's published number."),
        ],
    },
];
