/*
 * popular subscription presets
 * prices are in USD (monthly equivalent) — converted to user's currency at display time
 * prices last verified July 2026 against US list prices (standard individual
 * tier, monthly billing where a service offers both). Roughly 90 of the 160
 * entries were checked directly; the rest kept their March 2026 values because
 * no single authoritative figure could be confirmed — usage-based developer
 * tools and dating apps with personalised pricing especially.
 * Russian services are converted at ~78.6 RUB/USD and drift with the rate
 */
const presets = [

  // streaming
  { name: "Netflix", domain: "netflix.com", price: 19.99, cycle: "Monthly", color: "rose", category: "Streaming", popular: true },
  { name: "Disney+", domain: "disneyplus.com", price: 18.99, cycle: "Monthly", color: "blue", category: "Streaming", popular: true },
  { name: "Max", domain: "max.com", price: 16.99, cycle: "Monthly", color: "purple", category: "Streaming" },
  { name: "Hulu", domain: "hulu.com", price: 11.99, cycle: "Monthly", color: "green", category: "Streaming" },
  { name: "Apple TV+", domain: "tv.apple.com", price: 12.99, cycle: "Monthly", color: "slate", category: "Streaming" },
  { name: "Paramount+", domain: "paramountplus.com", price: 8.99, cycle: "Monthly", color: "blue", category: "Streaming" },
  { name: "Peacock", domain: "peacocktv.com", price: 10.99, cycle: "Monthly", color: "purple", category: "Streaming" },
  { name: "Amazon Prime", domain: "amazon.com", price: 14.99, cycle: "Monthly", color: "orange", category: "Streaming", popular: true },
  { name: "Crunchyroll", domain: "crunchyroll.com", price: 7.99, cycle: "Monthly", color: "orange", category: "Streaming" },

  // music
  { name: "Spotify", domain: "spotify.com", price: 12.99, cycle: "Monthly", color: "green", category: "Music", popular: true },
  { name: "Apple Music", domain: "music.apple.com", price: 10.99, cycle: "Monthly", color: "pink", category: "Music", popular: true },
  { name: "YouTube Premium", domain: "youtube.com", price: 15.99, cycle: "Monthly", color: "rose", category: "Music", popular: true },
  { name: "Audible", domain: "audible.com", price: 14.95, cycle: "Monthly", color: "orange", category: "Music" },

  // gaming
  { name: "Xbox Game Pass", domain: "xbox.com", price: 22.99, cycle: "Monthly", color: "green", category: "Gaming" },
  { name: "PlayStation Plus", domain: "playstation.com", price: 16.99, cycle: "Monthly", color: "blue", category: "Gaming" },
  { name: "Nintendo Switch Online", domain: "nintendo.com", price: 3.99, cycle: "Monthly", color: "rose", category: "Gaming" },
  { name: "EA Play", domain: "ea.com", price: 5.99, cycle: "Monthly", color: "blue", category: "Gaming" },

  // ai tools
  { name: "ChatGPT Plus", domain: "chatgpt.com", price: 20, cycle: "Monthly", color: "teal", category: "AI", popular: true },
  { name: "Claude Pro", domain: "claude.ai", price: 20, cycle: "Monthly", color: "orange", category: "AI" },
  { name: "Midjourney", domain: "midjourney.com", price: 10, cycle: "Monthly", color: "indigo", category: "AI" },
  { name: "GitHub Copilot", domain: "github.com", price: 10, cycle: "Monthly", color: "slate", category: "AI", popular: true },

  // productivity
  { name: "Microsoft 365", domain: "microsoft.com", price: 9.99, cycle: "Monthly", color: "blue", category: "Productivity", popular: true },
  { name: "Notion", domain: "notion.so", price: 12, cycle: "Monthly", color: "slate", category: "Productivity", popular: true },
  { name: "Slack", domain: "slack.com", price: 8.75, cycle: "Monthly", color: "purple", category: "Productivity" },
  { name: "Linear", domain: "linear.app", price: 10, cycle: "Monthly", color: "indigo", category: "Productivity" },
  { name: "Canva Pro", domain: "canva.com", price: 15, cycle: "Monthly", color: "cyan", category: "Productivity" },
  { name: "Figma", domain: "figma.com", price: 15, cycle: "Monthly", color: "purple", category: "Productivity" },
  { name: "Adobe Creative Cloud", domain: "adobe.com", price: 59.99, cycle: "Monthly", color: "rose", category: "Productivity" },

  // cloud storage
  { name: "iCloud+", domain: "icloud.com", price: 2.99, cycle: "Monthly", color: "blue", category: "Cloud" },
  { name: "Google One", domain: "one.google.com", price: 2.99, cycle: "Monthly", color: "cyan", category: "Cloud" },
  { name: "Dropbox", domain: "dropbox.com", price: 11.99, cycle: "Monthly", color: "blue", category: "Cloud" },

  // vpn / security
  { name: "NordVPN", domain: "nordvpn.com", price: 12.99, cycle: "Monthly", color: "indigo", category: "Security" },
  { name: "ExpressVPN", domain: "expressvpn.com", price: 12.99, cycle: "Monthly", color: "rose", category: "Security" },
  { name: "1Password", domain: "1password.com", price: 3.99, cycle: "Monthly", color: "blue", category: "Security" },

  // fitness
  { name: "Peloton", domain: "onepeloton.com", price: 15.99, cycle: "Monthly", color: "rose", category: "Fitness" },
  { name: "Apple Fitness+", domain: "fitness.apple.com", price: 9.99, cycle: "Monthly", color: "pink", category: "Fitness" },
  { name: "Strava", domain: "strava.com", price: 11.99, cycle: "Monthly", color: "orange", category: "Fitness" },

  // news / reading
  { name: "The Athletic", domain: "theathletic.com", price: 7.99, cycle: "Monthly", color: "slate", category: "News" },
  { name: "Kindle Unlimited", domain: "amazon.com/kindle", price: 11.99, cycle: "Monthly", color: "orange", category: "News" },
  { name: "Medium", domain: "medium.com", price: 5, cycle: "Monthly", color: "slate", category: "News" },

  // learning
  { name: "Duolingo", domain: "duolingo.com", price: 12.99, cycle: "Monthly", color: "green", category: "Learning" },
  { name: "Skillshare", domain: "skillshare.com", price: 13.99, cycle: "Monthly", color: "teal", category: "Learning" },
  { name: "Coursera Plus", domain: "coursera.org", price: 59, cycle: "Monthly", color: "blue", category: "Learning" },
  { name: "Udemy", domain: "udemy.com", price: 29.99, cycle: "Monthly", color: "purple", category: "Learning" },
  { name: "MasterClass", domain: "masterclass.com", price: 10, cycle: "Monthly", color: "slate", category: "Learning" },
  { name: "LinkedIn Learning", domain: "linkedin.com/learning", price: 39.99, cycle: "Monthly", color: "blue", category: "Learning" },

  // developer tools
  { name: "JetBrains", domain: "jetbrains.com", price: 24.9, cycle: "Monthly", color: "purple", category: "Developer Tools" },
  { name: "Vercel Pro", domain: "vercel.com", price: 20, cycle: "Monthly", color: "slate", category: "Developer Tools" },
  { name: "Netlify Pro", domain: "netlify.com", price: 19, cycle: "Monthly", color: "teal", category: "Developer Tools" },
  { name: "MongoDB Atlas", domain: "mongodb.com", price: 25, cycle: "Monthly", color: "green", category: "Developer Tools" },
  { name: "Railway", domain: "railway.app", price: 20, cycle: "Monthly", color: "purple", category: "Developer Tools" },
  { name: "PlanetScale", domain: "planetscale.com", price: 29, cycle: "Monthly", color: "blue", category: "Developer Tools" },
  { name: "Supabase Pro", domain: "supabase.com", price: 25, cycle: "Monthly", color: "green", category: "Developer Tools" },
  { name: "Sentry", domain: "sentry.io", price: 26, cycle: "Monthly", color: "indigo", category: "Developer Tools" },

  // dating
  { name: "Tinder Plus", domain: "tinder.com", price: 17.99, cycle: "Monthly", color: "pink", category: "Dating" },
  { name: "Bumble Premium", domain: "bumble.com", price: 29.99, cycle: "Monthly", color: "yellow", category: "Dating" },
  { name: "Hinge+", domain: "hinge.co", price: 19.99, cycle: "Monthly", color: "rose", category: "Dating" },
  { name: "Match.com", domain: "match.com", price: 23.99, cycle: "Monthly", color: "blue", category: "Dating" },

  // marketing
  { name: "Mailchimp", domain: "mailchimp.com", price: 26.5, cycle: "Monthly", color: "yellow", category: "Marketing" },
  { name: "Kit", domain: "kit.com", price: 39, cycle: "Monthly", color: "pink", category: "Marketing" },
  { name: "HubSpot", domain: "hubspot.com", price: 50, cycle: "Monthly", color: "orange", category: "Marketing" },
  { name: "Ahrefs", domain: "ahrefs.com", price: 129, cycle: "Monthly", color: "blue", category: "Marketing" },
  { name: "SEMrush", domain: "semrush.com", price: 129.95, cycle: "Monthly", color: "orange", category: "Marketing" },
  { name: "Grammarly Premium", domain: "grammarly.com", price: 12, cycle: "Monthly", color: "green", category: "Productivity" },

  // communication
  { name: "Zoom Pro", domain: "zoom.us", price: 16.99, cycle: "Monthly", color: "blue", category: "Communication" },
  { name: "Discord Nitro", domain: "discord.com", price: 9.99, cycle: "Monthly", color: "indigo", category: "Communication", popular: true },
  { name: "Telegram Premium", domain: "telegram.org", price: 4.99, cycle: "Monthly", color: "cyan", category: "Communication" },
  { name: "Calendly", domain: "calendly.com", price: 12, cycle: "Monthly", color: "blue", category: "Communication" },

  // creative
  { name: "Envato Elements", domain: "elements.envato.com", price: 16.50, cycle: "Monthly", color: "green", category: "Creative" },
  { name: "Adobe Lightroom", domain: "adobe.com/lightroom", price: 11.99, cycle: "Monthly", color: "blue", category: "Creative" },
  { name: "Adobe Premiere Pro", domain: "adobe.com/premiere", price: 22.99, cycle: "Monthly", color: "purple", category: "Creative" },
  { name: "Final Cut Pro", domain: "apple.com/final-cut-pro", price: 6.99, cycle: "Monthly", color: "slate", category: "Creative" },
  { name: "Framer", domain: "framer.com", price: 20, cycle: "Monthly", color: "purple", category: "Creative" },

  // photo & video storage
  { name: "Flickr Pro", domain: "flickr.com", price: 8.25, cycle: "Monthly", color: "pink", category: "Cloud" },
  { name: "Vimeo Starter", domain: "vimeo.com", price: 12, cycle: "Monthly", color: "cyan", category: "Cloud" },

  // food & delivery
  { name: "DoorDash DashPass", domain: "doordash.com", price: 9.99, cycle: "Monthly", color: "rose", category: "Food" },
  { name: "Uber One", domain: "uber.com", price: 9.99, cycle: "Monthly", color: "slate", category: "Food" },
  { name: "Grubhub+", domain: "grubhub.com", price: 9.99, cycle: "Monthly", color: "orange", category: "Food" },

  // finance
  { name: "QuickBooks Online", domain: "quickbooks.intuit.com", price: 38, cycle: "Monthly", color: "green", category: "Finance" },
  { name: "FreshBooks", domain: "freshbooks.com", price: 21, cycle: "Monthly", color: "blue", category: "Finance" },
  { name: "YNAB", domain: "youneedabudget.com", price: 14.99, cycle: "Monthly", color: "green", category: "Finance" },

  // project management
  { name: "Asana Premium", domain: "asana.com", price: 10.99, cycle: "Monthly", color: "rose", category: "Productivity" },
  { name: "Monday.com", domain: "monday.com", price: 10, cycle: "Monthly", color: "orange", category: "Productivity" },
  { name: "Trello Premium", domain: "trello.com", price: 6, cycle: "Monthly", color: "blue", category: "Productivity" },
  { name: "ClickUp", domain: "clickup.com", price: 7, cycle: "Monthly", color: "purple", category: "Productivity" },
  { name: "Airtable Plus", domain: "airtable.com", price: 20, cycle: "Monthly", color: "yellow", category: "Productivity" },

  // backup & sync
  { name: "Backblaze", domain: "backblaze.com", price: 9, cycle: "Monthly", color: "rose", category: "Cloud" },
  { name: "Sync.com", domain: "sync.com", price: 8, cycle: "Monthly", color: "blue", category: "Cloud" },
  { name: "pCloud", domain: "pcloud.com", price: 9.99, cycle: "Monthly", color: "cyan", category: "Cloud" },

  // health & meditation
  { name: "Headspace", domain: "headspace.com", price: 12.99, cycle: "Monthly", color: "orange", category: "Health" },
  { name: "Calm", domain: "calm.com", price: 14.99, cycle: "Monthly", color: "blue", category: "Health" },
  { name: "MyFitnessPal Premium", domain: "myfitnesspal.com", price: 19.99, cycle: "Monthly", color: "cyan", category: "Health" },
  { name: "Noom", domain: "noom.com", price: 59, cycle: "Monthly", color: "green", category: "Health" },

  // password managers
  { name: "LastPass Premium", domain: "lastpass.com", price: 3, cycle: "Monthly", color: "rose", category: "Security" },
  { name: "Dashlane Premium", domain: "dashlane.com", price: 4.99, cycle: "Monthly", color: "green", category: "Security" },
  { name: "Bitwarden Premium", domain: "bitwarden.com", price: 1.65, cycle: "Monthly", color: "blue", category: "Security" },

  // email & domains
  { name: "Google Workspace", domain: "workspace.google.com", price: 7.20, cycle: "Monthly", color: "blue", category: "Productivity" },
  { name: "Namecheap Domain", domain: "namecheap.com", price: 1.16, cycle: "Monthly", color: "orange", category: "Developer Tools" },
  { name: "ProtonMail Plus", domain: "proton.me", price: 4.99, cycle: "Monthly", color: "purple", category: "Security" },

  // streaming (international)
  { name: "Viki Pass", domain: "viki.com", price: 9.99, cycle: "Monthly", color: "orange", category: "Streaming" },
  { name: "Shudder", domain: "shudder.com", price: 5.99, cycle: "Monthly", color: "rose", category: "Streaming" },
  { name: "BritBox", domain: "britbox.com", price: 8.99, cycle: "Monthly", color: "blue", category: "Streaming" },

  // Yandex / Russian services (prices stored as USD equivalent)
  { name: "Яндекс Плюс", domain: "plus.yandex.ru", price: 5.71, cycle: "Monthly", color: "rose", category: "Streaming", popular: true },
  { name: "Яндекс Музыка", domain: "music.yandex.ru", price: 2.15, cycle: "Monthly", color: "yellow", category: "Music" },
  { name: "Яндекс 360", domain: "360.yandex.ru", price: 3.17, cycle: "Monthly", color: "blue", category: "Cloud" },
  { name: "Яндекс Диск", domain: "disk.yandex.ru", price: 1.09, cycle: "Monthly", color: "yellow", category: "Cloud" },
  { name: "Иви", domain: "ivi.ru", price: 5.08, cycle: "Monthly", color: "rose", category: "Streaming" },
  { name: "Амедиатека", domain: "amediateka.ru", price: 3.80, cycle: "Monthly", color: "purple", category: "Streaming" },

  // more AI tools
  { name: "Perplexity Pro", domain: "perplexity.ai", price: 20, cycle: "Monthly", color: "cyan", category: "AI" },
  { name: "Runway", domain: "runwayml.com", price: 15, cycle: "Monthly", color: "purple", category: "AI" },
  { name: "ElevenLabs", domain: "elevenlabs.io", price: 6, cycle: "Monthly", color: "blue", category: "AI" },
  { name: "Jasper", domain: "jasper.ai", price: 49, cycle: "Monthly", color: "green", category: "AI" },
  { name: "Copy.ai", domain: "copy.ai", price: 49, cycle: "Monthly", color: "purple", category: "AI" },
  { name: "Writesonic", domain: "writesonic.com", price: 16, cycle: "Monthly", color: "indigo", category: "AI" },
  { name: "Synthesia", domain: "synthesia.io", price: 30, cycle: "Monthly", color: "blue", category: "AI" },
  { name: "Descript", domain: "descript.com", price: 24, cycle: "Monthly", color: "green", category: "AI" },
  { name: "Otter.ai", domain: "otter.ai", price: 16.99, cycle: "Monthly", color: "blue", category: "AI" },
  { name: "Notion AI", domain: "notion.so", price: 10, cycle: "Monthly", color: "slate", category: "AI" },
  { name: "Cursor Pro", domain: "cursor.sh", price: 20, cycle: "Monthly", color: "blue", category: "AI" },
  { name: "Replit Core", domain: "replit.com", price: 25, cycle: "Monthly", color: "orange", category: "AI" },
  { name: "v0 Pro", domain: "v0.dev", price: 20, cycle: "Monthly", color: "slate", category: "AI" },

  // more gaming
  { name: "Humble Choice", domain: "humblebundle.com", price: 14.99, cycle: "Monthly", color: "pink", category: "Gaming" },
  { name: "Ubisoft+", domain: "ubisoft.com", price: 17.99, cycle: "Monthly", color: "blue", category: "Gaming" },
  { name: "GeForce Now", domain: "nvidia.com/geforce-now", price: 9.99, cycle: "Monthly", color: "green", category: "Gaming" },
  { name: "Roblox Premium", domain: "roblox.com", price: 4.99, cycle: "Monthly", color: "rose", category: "Gaming" },
  { name: "World of Warcraft", domain: "worldofwarcraft.com", price: 14.99, cycle: "Monthly", color: "orange", category: "Gaming" },
  { name: "Final Fantasy XIV", domain: "finalfantasyxiv.com", price: 12.99, cycle: "Monthly", color: "blue", category: "Gaming" },
  { name: "Twitch Turbo", domain: "twitch.tv", price: 11.99, cycle: "Monthly", color: "purple", category: "Gaming" },

  // more music
  { name: "Tidal HiFi", domain: "tidal.com", price: 10.99, cycle: "Monthly", color: "slate", category: "Music" },
  { name: "Deezer Premium", domain: "deezer.com", price: 11.99, cycle: "Monthly", color: "purple", category: "Music" },
  { name: "Amazon Music", domain: "music.amazon.com", price: 12.99, cycle: "Monthly", color: "cyan", category: "Music" },
  { name: "SoundCloud Go+", domain: "soundcloud.com", price: 9.99, cycle: "Monthly", color: "orange", category: "Music" },
  { name: "Pandora Premium", domain: "pandora.com", price: 10.99, cycle: "Monthly", color: "blue", category: "Music" },
  { name: "Qobuz", domain: "qobuz.com", price: 12.99, cycle: "Monthly", color: "indigo", category: "Music" },
  { name: "VK Музыка", domain: "vk.ru/music", price: 1.59, cycle: "Monthly", color: "blue", category: "Music" },
  { name: "Zvuk", domain: "zvuk.com", price: 2.15, cycle: "Monthly", color: "purple", category: "Music" },

  // more dev & IT tools
  { name: "DigitalOcean", domain: "digitalocean.com", price: 5, cycle: "Monthly", color: "blue", category: "Developer Tools" },
  { name: "Linode", domain: "linode.com", price: 5, cycle: "Monthly", color: "green", category: "Developer Tools" },
  { name: "Heroku", domain: "heroku.com", price: 7, cycle: "Monthly", color: "purple", category: "Developer Tools" },
  { name: "Cloudflare Pro", domain: "cloudflare.com", price: 20, cycle: "Monthly", color: "orange", category: "Developer Tools" },
  { name: "Postman", domain: "postman.com", price: 14, cycle: "Monthly", color: "orange", category: "Developer Tools" },
  { name: "CircleCI", domain: "circleci.com", price: 30, cycle: "Monthly", color: "green", category: "Developer Tools" },
  { name: "Travis CI", domain: "travis-ci.com", price: 69, cycle: "Monthly", color: "rose", category: "Developer Tools" },
  { name: "Datadog", domain: "datadoghq.com", price: 15, cycle: "Monthly", color: "purple", category: "Developer Tools" },
  { name: "New Relic", domain: "newrelic.com", price: 25, cycle: "Monthly", color: "green", category: "Developer Tools" },
  { name: "Algolia", domain: "algolia.com", price: 35, cycle: "Monthly", color: "blue", category: "Developer Tools" },
  { name: "Twilio", domain: "twilio.com", price: 15, cycle: "Monthly", color: "rose", category: "Developer Tools" },
  { name: "Auth0", domain: "auth0.com", price: 23, cycle: "Monthly", color: "orange", category: "Developer Tools" },
  { name: "LaunchDarkly", domain: "launchdarkly.com", price: 10, cycle: "Monthly", color: "slate", category: "Developer Tools" },

  // Streaming: +1 to make 12 (was 11)
  { name: "Fandor", domain: "fandor.com", price: 4.99, cycle: "Monthly", color: "indigo", category: "Streaming" },

  // Fitness: +1 to make 4 (was 3)
  { name: "Fitbit Premium", domain: "fitbit.com", price: 9.99, cycle: "Monthly", color: "teal", category: "Fitness" },

  // News: +1 to make 4 (was 3)
  { name: "The Guardian", domain: "theguardian.com", price: 5.99, cycle: "Monthly", color: "blue", category: "News" },

  // Marketing: +1 to make 6 (was 5)
  { name: "ConvertKit", domain: "convertkit.com", price: 39, cycle: "Monthly", color: "indigo", category: "Marketing" },

  // Creative: +1 to make 6 (was 5)
  { name: "Procreate", domain: "procreate.com", price: 4.99, cycle: "Monthly", color: "pink", category: "Creative" },

  // Food: +1 to make 4 (was 3)
  { name: "Instacart+", domain: "instacart.com", price: 9.99, cycle: "Monthly", color: "green", category: "Food" },

  // Finance: +1 to make 4 (was 3)
  { name: "Quicken", domain: "quicken.com", price: 9.99, cycle: "Monthly", color: "blue", category: "Finance" },

  // AI: +1 to make 18 (was 17)
  { name: "Gemini Advanced", domain: "gemini.google.com", price: 19.99, cycle: "Monthly", color: "blue", category: "AI" },

  // Gaming: +1 to make 12 (was 11)
  { name: "Apple Arcade", domain: "apple.com/apple-arcade", price: 6.99, cycle: "Monthly", color: "blue", category: "Gaming" },

  // Music: +1 to make 14 (was 13)
  { name: "Яндекс Музыка Плюс", domain: "music.yandex.com", price: 3.25, cycle: "Monthly", color: "yellow", category: "Music" },

  // Security: +1 to make 8 (was 7)
  { name: "Surfshark", domain: "surfshark.com", price: 15.45, cycle: "Monthly", color: "teal", category: "Security" }
];

function getCategories() {
  const cats = [];
  for (let i = 0; i < presets.length; i++) {
    const cat = presets[i].category;
    if (cats.indexOf(cat) === -1) {
      cats.push(cat);
    }
  }
  return cats;
}
