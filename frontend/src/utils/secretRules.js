// Known credential formats for the Secret Scanner.
//
// Each rule: `hint` strings are searched first, so a file without them never
// runs the regex. Capture group 1 is the secret. Formats follow the providers'
// documentation and gitleaks 8.30.1 (MIT); see docs/SENTINEL_AI_RESEARCH_REGISTER.md R27-R29.
// `revoke` tells the owner what to do; links go to the provider's own site.

const B = "(?![A-Za-z0-9_-])"; // the token must end here

const GITHUB = { text: "Delete the token in GitHub: Settings → Developer settings.", url: "https://github.com/settings/tokens" };
const GITLAB = { text: "Revoke the token in GitLab under Access tokens (user, project or group).", url: "https://docs.gitlab.com/security/tokens/" };
const SLACK = { text: "Revoke the token on the app's page, or call auth.revoke.", url: "https://api.slack.com/apps" };
const AWS = { text: "Create a new access key, switch to it, then deactivate and delete this one in IAM. Check CloudTrail for use you do not recognise.", url: "https://docs.aws.amazon.com/IAM/latest/UserGuide/id_credentials_access-keys.html" };
const own = (name, url) => ({ text: `Delete this key in ${name} and create a new one.`, url });

export const RULES = [
    { id: "github-token", name: "GitHub token", severity: "high", hint: ["ghp_", "gho_", "ghu_", "ghr_", "ghs_"], re: `\\b(gh[pousr]_[A-Za-z0-9]{36})${B}`, check: "crc32", revoke: GITHUB },
    // Installation tokens became ghs_APPID_JWT from 27 April 2026.
    { id: "github-app-token", name: "GitHub App installation token", severity: "high", hint: ["ghs_"], re: "\\b(ghs_\\d+_eyJ[\\w-]+\\.[\\w-]+\\.[\\w-]+)", revoke: { text: "Installation tokens expire within an hour. Revoke it through the API, and check how the app's private key is stored.", url: "https://docs.github.com/en/rest/apps/installations" } },
    { id: "github-fine-grained", name: "GitHub fine-grained token", severity: "high", hint: ["github_pat_"], re: `\\b(github_pat_[A-Za-z0-9]{22}_[A-Za-z0-9]{59})${B}`, revoke: GITHUB },
    { id: "gitlab-token", name: "GitLab token", severity: "high", hint: ["glpat-", "gldt-", "glrt-", "glrtr-", "gloas-", "glptt-", "glcbt-", "glagent-", "glsoat-"], re: `\\b((?:glpat|gldt|glrt|glrtr|gloas|glptt|glcbt|glagent|glsoat)-[\\w-]{20,300}(?:\\.[0-9a-z]{2}[0-9a-z]{7})?)`, revoke: GITLAB },
    { id: "aws-access-key", name: "AWS access key ID", severity: "high", hint: ["AKIA", "ASIA"], re: "(?<![A-Za-z0-9+/])((?:AKIA|ASIA)[A-Z2-7]{16})(?![A-Za-z0-9+/])", revoke: AWS, note: "The ID alone cannot sign in; look for the secret key near it." },
    { id: "aws-secret-key", name: "AWS secret access key", severity: "high", hint: ["aws", "AWS", "Aws", "secretAccessKey", "SecretAccessKey"], re: "(?:aws.{0,20}?(?:secret|sk).{0,20}?|secret_?access_?key.{0,5}?)[=:>,\\s\"'`]{1,8}([A-Za-z0-9/+]{40})(?![A-Za-z0-9/+=])", flags: "i", entropy: 4, revoke: AWS },
    { id: "aws-bedrock", name: "Amazon Bedrock API key", severity: "high", hint: ["ABSK"], re: "\\b(ABSK[A-Za-z0-9+/]{109,269}={0,2})", revoke: AWS },
    { id: "anthropic", name: "Anthropic API key", severity: "high", hint: ["sk-ant-"], re: "\\b(sk-ant-(?:api|admin|oat)\\d\\d-[\\w-]{80,120})", revoke: own("the Claude Console", "https://platform.claude.com/settings/keys") },
    { id: "openai", name: "OpenAI API key", severity: "high", hint: ["T3BlbkFJ"], re: "\\b(sk-(?:(?:proj|svcacct|admin)-)?[\\w-]{20,80}T3BlbkFJ[\\w-]{20,80})", revoke: own("the OpenAI dashboard", "https://platform.openai.com/api-keys") },
    { id: "openrouter", name: "OpenRouter API key", severity: "high", hint: ["sk-or-v1-"], re: `\\b(sk-or-v1-[a-f0-9]{64})${B}`, revoke: own("OpenRouter", "https://openrouter.ai/settings/keys") },
    { id: "groq", name: "Groq API key", severity: "high", hint: ["gsk_"], re: `\\b(gsk_[A-Za-z0-9]{52})${B}`, revoke: own("the Groq console", "https://console.groq.com/keys") },
    { id: "perplexity", name: "Perplexity API key", severity: "high", hint: ["pplx-"], re: `\\b(pplx-[A-Za-z0-9]{48})${B}`, revoke: own("Perplexity settings", "https://www.perplexity.ai/settings/api") },
    { id: "huggingface", name: "Hugging Face token", severity: "high", hint: ["hf_", "api_org_"], re: `\\b((?:hf|api_org)_[A-Za-z]{34})${B}`, revoke: own("Hugging Face", "https://huggingface.co/settings/tokens") },
    { id: "google-api-key", name: "Google API key", severity: "medium", hint: ["AIza"], re: `(?<![\\w-])(AIza[\\w-]{35})${B}`, revoke: own("the Google Cloud console", "https://console.cloud.google.com/apis/credentials"), note: "Keys for Maps or Firebase are often public on purpose. They still need to be restricted to your sites and APIs." },
    { id: "google-oauth-secret", name: "Google OAuth client secret", severity: "high", hint: ["GOCSPX-"], re: `\\b(GOCSPX-[\\w-]{28})${B}`, revoke: own("the Google Cloud console", "https://console.cloud.google.com/apis/credentials") },
    { id: "google-oauth-token", name: "Google OAuth access token", severity: "medium", hint: ["ya29."], re: "\\b(ya29\\.[\\w-]{30,})", revoke: { text: "Access tokens expire within about an hour. Remove the app's access in your Google account.", url: "https://myaccount.google.com/connections" } },
    { id: "azure-client-secret", name: "Microsoft Entra client secret", severity: "high", hint: ["Q~"], re: "(?:^|[\\\\'\"`\\s>=:(,)])([\\w~.-]{3}\\dQ~[\\w~.-]{31,34})(?=$|[\\\\'\"`\\s<),;])", revoke: own("the app registration in Microsoft Entra", "https://entra.microsoft.com/") },
    { id: "azure-storage-key", name: "Azure Storage account key", severity: "high", hint: ["AccountKey=", "accountkey="], re: "AccountKey=([A-Za-z0-9+/]{86}==)", flags: "i", revoke: { text: "Rotate the key in the storage account under Access keys.", url: "https://learn.microsoft.com/azure/storage/common/storage-account-keys-manage" } },
    { id: "slack-token", name: "Slack token", severity: "high", hint: ["xox"], re: "\\b(xox[abeoprs]-[A-Za-z0-9-]{10,250})", revoke: SLACK, mustHave: /\d/ },
    { id: "slack-app-token", name: "Slack app-level token", severity: "high", hint: ["xapp-"], re: "\\b(xapp-\\d-[A-Z0-9]+-\\d+-[a-z0-9]{20,})", flags: "i", revoke: SLACK },
    { id: "slack-webhook", name: "Slack webhook address", severity: "medium", hint: ["hooks.slack.com"], re: "(https?://hooks\\.slack\\.com/(?:services|workflows|triggers)/[A-Za-z0-9+/_-]{30,80})", revoke: { ...SLACK, text: "Remove the webhook on the app's page. Anyone with this address can post to the channel." } },
    { id: "discord-webhook", name: "Discord webhook address", severity: "medium", hint: ["/api/webhooks/"], re: "(https?://(?:\\w+\\.)?discord(?:app)?\\.com/api/webhooks/\\d{17,20}/[\\w-]{60,72})", revoke: { text: "Delete the webhook in the channel's Integrations settings.", url: "https://support.discord.com/hc/en-us/articles/228383668-Intro-to-Webhooks" } },
    { id: "telegram-bot", name: "Telegram bot token", severity: "high", hint: [":AA"], re: `(?<![\\w-])(\\d{8,10}:AA[\\w-]{33})${B}`, revoke: { text: "Send /revoke to @BotFather in Telegram.", url: "https://core.telegram.org/bots/features#botfather" } },
    { id: "stripe-live", name: "Stripe live secret key", severity: "high", hint: ["sk_live_", "rk_live_"], re: "\\b((?:sk|rk)_live_[A-Za-z0-9]{16,247})", revoke: { text: "Roll the key in the Stripe dashboard and review recent payments and payouts.", url: "https://dashboard.stripe.com/apikeys" } },
    { id: "stripe-test", name: "Stripe test key", severity: "low", hint: ["sk_test_", "rk_test_"], re: "\\b((?:sk|rk)_test_[A-Za-z0-9]{16,247})", revoke: own("the Stripe dashboard", "https://dashboard.stripe.com/test/apikeys"), note: "Test keys cannot move real money." },
    { id: "square", name: "Square access token", severity: "high", hint: ["sq0atp-", "sq0csp-"], re: `\\b(sq0(?:atp|csp)-[\\w-]{22,43})${B}`, revoke: own("the Square developer console", "https://developer.squareup.com/apps") },
    { id: "shopify", name: "Shopify token", severity: "high", hint: ["shpat_", "shpca_", "shppa_", "shpss_"], re: `\\b(shp(?:at|ca|pa|ss)_[a-fA-F0-9]{32})${B}`, revoke: own("the Shopify admin", "https://shopify.dev/docs/apps/build/authentication-authorization") },
    { id: "npm", name: "npm access token", severity: "high", hint: ["npm_"], re: `\\b(npm_[A-Za-z0-9]{36})${B}`, check: "crc32", revoke: { text: "Revoke it on npmjs.com under Access Tokens, then check that your packages have no unexpected releases.", url: "https://docs.npmjs.com/revoking-access-tokens" } },
    { id: "pypi", name: "PyPI upload token", severity: "high", hint: ["pypi-AgE"], re: "\\b(pypi-AgE[\\w-]{50,1000})", revoke: own("PyPI account settings", "https://pypi.org/manage/account/") },
    { id: "rubygems", name: "RubyGems API key", severity: "high", hint: ["rubygems_"], re: `\\b(rubygems_[a-f0-9]{48})${B}`, revoke: own("RubyGems", "https://rubygems.org/profile/api_keys") },
    { id: "docker", name: "Docker access token", severity: "high", hint: ["dckr_pat_", "dckr_oat_"], re: `\\b(dckr_[po]at_[\\w-]{27,40})${B}`, revoke: own("Docker account settings", "https://docs.docker.com/security/access-tokens/") },
    { id: "sendgrid", name: "SendGrid API key", severity: "high", hint: ["SG."], re: `\\b(SG\\.[\\w-]{20,24}\\.[\\w-]{39,50})${B}`, revoke: own("SendGrid", "https://app.sendgrid.com/settings/api_keys") },
    { id: "mailgun", name: "Mailgun API key", severity: "high", hint: ["key-"], re: `(?<![\\w-])(key-[a-f0-9]{32})${B}`, revoke: own("Mailgun", "https://app.mailgun.com/") },
    { id: "mailchimp", name: "Mailchimp API key", severity: "high", hint: ["-us"], re: `(?<![\\w-])([a-f0-9]{32}-us\\d{1,2})${B}`, revoke: own("Mailchimp", "https://admin.mailchimp.com/account/api/") },
    { id: "twilio", name: "Twilio API key ID", severity: "medium", hint: ["SK"], re: "\\b(SK[0-9a-f]{32})\\b", near: /twilio/i, revoke: own("the Twilio console", "https://console.twilio.com/") },
    { id: "digitalocean", name: "DigitalOcean token", severity: "high", hint: ["dop_v1_", "doo_v1_", "dor_v1_"], re: `\\b(do[opr]_v1_[a-f0-9]{64})${B}`, revoke: own("DigitalOcean", "https://cloud.digitalocean.com/account/api/tokens") },
    { id: "databricks", name: "Databricks token", severity: "high", hint: ["dapi"], re: `\\b(dapi[a-f0-9]{32}(?:-\\d)?)${B}`, revoke: own("Databricks", "https://docs.databricks.com/dev-tools/auth/pat.html") },
    { id: "grafana", name: "Grafana token", severity: "high", hint: ["glsa_", "glc_"], re: "\\b(glsa_[A-Za-z0-9]{32}_[A-Fa-f0-9]{8}|glc_[A-Za-z0-9+/]{32,400}={0,3})", revoke: own("Grafana", "https://grafana.com/docs/grafana/latest/administration/service-accounts/") },
    { id: "postman", name: "Postman API key", severity: "high", hint: ["PMAK-"], re: `\\b(PMAK-[a-f0-9]{24}-[a-f0-9]{34})${B}`, revoke: own("Postman", "https://go.postman.co/settings/me/api-keys") },
    { id: "linear", name: "Linear API key", severity: "high", hint: ["lin_api_"], re: `\\b(lin_api_[A-Za-z0-9]{40})${B}`, revoke: own("Linear", "https://linear.app/settings") },
    { id: "notion", name: "Notion token", severity: "high", hint: ["ntn_"], re: `\\b(ntn_[0-9]{11}[A-Za-z0-9]{35})${B}`, revoke: own("Notion", "https://www.notion.so/profile/integrations") },
    { id: "vault", name: "HashiCorp Vault token", severity: "high", hint: ["hvs.", "hvb."], re: "\\b(hv[sb]\\.[\\w-]{90,300})", revoke: { text: "Run vault token revoke with this token's accessor.", url: "https://developer.hashicorp.com/vault/docs/commands/token/revoke" } },
    { id: "terraform", name: "Terraform Cloud token", severity: "high", hint: [".atlasv1."], re: "\\b([A-Za-z0-9]{14}\\.atlasv1\\.[\\w=-]{60,70})", revoke: own("HCP Terraform", "https://app.terraform.io/app/settings/tokens") },
    { id: "newrelic", name: "New Relic user key", severity: "high", hint: ["NRAK-"], re: `\\b(NRAK-[A-Z0-9]{27})${B}`, revoke: own("New Relic", "https://one.newrelic.com/api-keys") },
    { id: "sentry", name: "Sentry token", severity: "high", hint: ["sntrys_", "sntryu_"], re: "\\b(sntryu_[a-f0-9]{64}|sntrys_eyJ[\\w+/=]{40,500})", revoke: own("Sentry", "https://sentry.io/settings/account/api/auth-tokens/") },
    { id: "atlassian", name: "Atlassian API token", severity: "high", hint: ["ATATT3"], re: "\\b(ATATT3[\\w=-]{180,200})", revoke: own("your Atlassian account", "https://id.atlassian.com/manage-profile/security/api-tokens") },
    { id: "heroku", name: "Heroku API key", severity: "high", hint: ["HRKU-"], re: `\\b(HRKU-AA[\\w-]{58})${B}`, revoke: own("Heroku account settings", "https://dashboard.heroku.com/account") },
    { id: "planetscale", name: "PlanetScale credential", severity: "high", hint: ["pscale_"], re: "\\b(pscale_(?:tkn|oauth|pw)_[\\w=.-]{32,64})", revoke: own("PlanetScale", "https://app.planetscale.com/") },
    { id: "nats", name: "NATS private key (seed)", severity: "high", hint: ["SU", "SA", "SO", "SN", "SC", "SX"], re: "(?<![A-Za-z0-9+/=_-])(S[UAONCX][A-Z2-7]{56})(?![A-Za-z0-9+/=_-])", entropy: 3.5, mustHave: /\d/, revoke: { text: "Create a new NKey, then remove the old public key from the NATS server or account." } },
    { id: "age", name: "age private key", severity: "high", hint: ["AGE-SECRET-KEY-1"], re: "\\b(AGE-SECRET-KEY-1[QPZRY9X8GF2TVDW0S3JN54KHCE6MUA7L]{58})", revoke: { text: "Create a new age key and re-encrypt everything this key can open." } },
];

export const GENERIC_REVOKE = { text: "Change this credential where it is used, then remove it from the file." };
export const KEY_REVOKE = { text: "Generate a new key pair, replace the public key everywhere it is trusted, and revoke any certificate issued for this key." };
