// Made-up samples. All domains end in .example, which can never be registered.

export const SAMPLES = [
    {
        name: "Bank message asking for an OTP", type: "message",
        text: "URGENT: Your HDFC account will be blocked today. Your KYC has expired.\nVerify now at http://hdfc-kyc-verify.example/login and share the OTP you receive to keep your account active.\nDo not call the branch. - HDFC Support Team",
    },
    {
        name: "Parcel fee message", type: "message",
        text: "Your parcel could not be delivered. Pay a redelivery fee of $1.99 within 24 hours at http://post-redelivery.example/pay or it will be returned.",
    },
    {
        name: "Email that fails PayPal’s checks", type: "email",
        text: "Received: from relay.bulkmail.example (relay.bulkmail.example [192.0.2.99]) by mx.recipient.example; Tue, 22 Dec 2026 09:14:28 +0000\nAuthentication-Results: mx.recipient.example; spf=fail smtp.mailfrom=bulkmail.example; dkim=none; dmarc=fail header.from=paypal.com\nFrom: \"PayPal Security\" <security@paypal.com>\nReply-To: help-desk@paypa1-support.example\nTo: user@recipient.example\nSubject: Urgent: confirm your account\nDate: Tue, 22 Dec 2026 09:02:05 +0000\nMessage-ID: <a1@bulkmail.example>\n\nYour account is limited. Verify your password at http://paypa1-support.example/login",
    },
];
