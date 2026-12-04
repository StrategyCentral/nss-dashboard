/**
 * Every place a product can be sold: the website's own store, marketplaces,
 * social shops, digital product platforms, app stores and the rest.
 *
 * This file only names things. It has no server imports, so pages use it too.
 *
 * Adding a platform: one line in PLATFORM_ROWS. Adding a group: one entry in
 * STORE_GROUPS, and say which kinds of product it takes so the suite can
 * suggest it for the right products.
 *
 * `url` is where a seller signs in or starts. It is a starting point only:
 * every store has its own "Seller login link" under Settings that wins.
 */

export const PRODUCT_KINDS = {
  physical: { label: 'Physical product',      short: 'Physical' },
  digital:  { label: 'Digital download',      short: 'Digital' },
  software: { label: 'Software or app',       short: 'Software' },
  trading:  { label: 'Trading tool',          short: 'Trading' },
  course:   { label: 'Course or membership',  short: 'Course' },
  book:     { label: 'Book or audio',         short: 'Book' },
  design:   { label: 'Design or artwork',     short: 'Design' },
  service:  { label: 'Service',               short: 'Service' },
  event:    { label: 'Event or booking',      short: 'Event' },
} as const;
export type ProductKind = keyof typeof PRODUCT_KINDS;

export function isProductKind(v: unknown): v is ProductKind {
  return typeof v === 'string' && v in PRODUCT_KINDS;
}

export interface StoreGroup {
  id: string;
  label: string;
  hint: string;
  color: string;
  /** The kinds of product this group of platforms sells. */
  takes: ProductKind[];
}

export const STORE_GROUPS: StoreGroup[] = [
  { id: 'own',        label: 'Your own store',            hint: 'A store you own and control. One of these is usually the main store.', color: '#E7258D', takes: ['physical', 'digital', 'software', 'trading', 'course', 'book', 'design', 'service', 'event'] },
  { id: 'market',     label: 'Marketplaces',              hint: 'The big shopping sites where buyers already are.',                     color: '#ff8c00', takes: ['physical'] },
  { id: 'aunz',       label: 'Australia and New Zealand', hint: 'Local marketplaces.',                                                  color: '#FFCC2A', takes: ['physical'] },
  { id: 'social',     label: 'Social shops',              hint: 'Selling inside the social apps.',                                      color: '#69C9D0', takes: ['physical', 'digital'] },
  { id: 'digital',    label: 'Digital products',          hint: 'Downloads, templates, prompts, licences.',                             color: '#04AAE8', takes: ['digital', 'software', 'trading', 'course', 'book', 'design'] },
  { id: 'courses',    label: 'Courses and memberships',   hint: 'Teaching, communities and paid subscriptions.',                        color: '#b48cff', takes: ['course'] },
  { id: 'launch',     label: 'Affiliate marketplaces',    hint: 'List the product once and affiliates sell it for a commission.',       color: '#A8CF45', takes: ['digital', 'software', 'course', 'trading'] },
  { id: 'trading',    label: 'Trading tools',             hint: 'Where traders buy indicators, bots and signals.',                      color: '#4f7cff', takes: ['trading'] },
  { id: 'apps',       label: 'Software and app stores',   hint: 'Apps, plugins, extensions and code.',                                  color: '#00c2a8', takes: ['software'] },
  { id: 'books',      label: 'Books and audio',           hint: 'Ebooks, print on demand books and audiobooks.',                        color: '#d9a15b', takes: ['book'] },
  { id: 'pod',        label: 'Print on demand and merch', hint: 'Upload a design; they print and post it.',                             color: '#ff6b6b', takes: ['design', 'physical'] },
  { id: 'creative',   label: 'Stock and creative assets', hint: 'Photos, video, music, templates, 3D and fonts.',                       color: '#c86bff', takes: ['design', 'digital'] },
  { id: 'wholesale',  label: 'Wholesale and trade',       hint: 'Selling in bulk to other businesses.',                                 color: '#8fa3ad', takes: ['physical'] },
  { id: 'services',   label: 'Services',                  hint: 'Selling work by the job or by the hour.',                              color: '#5bd98a', takes: ['service'] },
  { id: 'events',     label: 'Events and bookings',       hint: 'Tickets, tours, classes and appointments.',                            color: '#ffa7d1', takes: ['event', 'service'] },
  { id: 'local',      label: 'Local classifieds',         hint: 'Free listings near the buyer.',                                        color: '#9aa0a6', takes: ['physical', 'service'] },
];

export interface StorePlatform {
  key: string;
  name: string;
  group: string;
  /** Where a seller signs in or starts, with https://. */
  url: string;
  /** What the platform calls the account: Seller ID, Shop name ... */
  idLabel: string;
  /** A live sales connection the suite can read. */
  connect?: 'woocommerce' | 'gumroad';
}

type Row = [key: string, name: string, url: string, idLabel?: string, connect?: StorePlatform['connect']];

const PLATFORM_ROWS: Record<string, Row[]> = {
  own: [
    ['woocommerce', 'WooCommerce', 'woocommerce.com', 'Store address', 'woocommerce'],
    ['shopify', 'Shopify', 'admin.shopify.com', 'Store name'],
    ['bigcommerce', 'BigCommerce', 'login.bigcommerce.com', 'Store hash'],
    ['wix', 'Wix Stores', 'manage.wix.com', 'Site name'],
    ['squarespace', 'Squarespace', 'account.squarespace.com', 'Site name'],
    ['magento', 'Adobe Commerce (Magento)', 'business.adobe.com', 'Store address'],
    ['prestashop', 'PrestaShop', 'prestashop.com', 'Store address'],
    ['opencart', 'OpenCart', 'opencart.com', 'Store address'],
    ['ecwid', 'Ecwid', 'my.ecwid.com', 'Store ID'],
    ['square-online', 'Square Online', 'squareup.com/dashboard', 'Site name'],
    ['webflow', 'Webflow Ecommerce', 'webflow.com/dashboard', 'Site name'],
    ['bigcartel', 'Big Cartel', 'my.bigcartel.com', 'Shop name'],
    ['shopline', 'Shopline', 'shopline.com', 'Store name'],
    ['maropost', 'Maropost Commerce (Neto)', 'maropost.com', 'Store address'],
    ['ace-funnel', 'ACE Funnel', 'acefunnel.app', 'Funnel name'],
    ['stripe-links', 'Stripe Payment Links', 'dashboard.stripe.com/payment-links', 'Account name'],
    ['own-site', 'Own website checkout', '', 'Site address'],
  ],
  market: [
    ['amazon', 'Amazon', 'sellercentral.amazon.com', 'Seller ID'],
    ['ebay', 'eBay', 'www.ebay.com/sh/ovw', 'Username'],
    ['etsy', 'Etsy', 'www.etsy.com/your/shops/me/dashboard', 'Shop name'],
    ['walmart', 'Walmart Marketplace', 'seller.walmart.com', 'Partner ID'],
    ['temu', 'Temu', 'seller.temu.com', 'Shop name'],
    ['aliexpress', 'AliExpress', 'sell.aliexpress.com', 'Store number'],
    ['shein', 'SHEIN Marketplace', 'www.shein.com', 'Store name'],
    ['target-plus', 'Target Plus', 'plus.target.com', 'Seller ID'],
    ['wayfair', 'Wayfair', 'partners.wayfair.com', 'Supplier ID'],
    ['newegg', 'Newegg', 'sellerportal.newegg.com', 'Seller ID'],
    ['rakuten', 'Rakuten', 'www.rakuten.com', 'Shop name'],
    ['mercadolibre', 'Mercado Libre', 'www.mercadolibre.com', 'Seller name'],
    ['allegro', 'Allegro', 'allegro.pl', 'Seller name'],
    ['bol', 'bol', 'partner.bol.com', 'Seller ID'],
    ['cdiscount', 'Cdiscount', 'seller.cdiscount.com', 'Seller ID'],
    ['zalando', 'Zalando', 'www.zalando.com', 'Partner name'],
    ['otto', 'OTTO Market', 'www.otto.market', 'Partner ID'],
    ['kaufland', 'Kaufland Global Marketplace', 'www.kaufland.com', 'Seller name'],
    ['manomano', 'ManoMano', 'www.manomano.com', 'Seller name'],
    ['onbuy', 'OnBuy', 'seller.onbuy.com', 'Seller ID'],
    ['fruugo', 'Fruugo', 'www.fruugo.com', 'Retailer name'],
    ['flipkart', 'Flipkart', 'seller.flipkart.com', 'Seller ID'],
    ['lazada', 'Lazada', 'sellercenter.lazada.com', 'Seller ID'],
    ['shopee', 'Shopee', 'shopee.com', 'Shop name'],
    ['tokopedia', 'Tokopedia', 'www.tokopedia.com', 'Shop name'],
    ['coupang', 'Coupang', 'wing.coupang.com', 'Vendor ID'],
    ['qoo10', 'Qoo10', 'www.qoo10.com', 'Seller ID'],
    ['trendyol', 'Trendyol', 'www.trendyol.com', 'Seller ID'],
    ['noon', 'noon', 'www.noon.com', 'Seller name'],
    ['jumia', 'Jumia', 'www.jumia.com', 'Shop name'],
    ['takealot', 'Takealot', 'www.takealot.com', 'Seller name'],
    ['wish', 'Wish', 'merchant.wish.com', 'Merchant name'],
    ['bonanza', 'Bonanza', 'www.bonanza.com', 'Booth name'],
    ['mercari', 'Mercari', 'www.mercari.com', 'Username'],
    ['poshmark', 'Poshmark', 'poshmark.com', 'Closet name'],
    ['depop', 'Depop', 'www.depop.com', 'Username'],
    ['vinted', 'Vinted', 'www.vinted.com', 'Username'],
    ['stockx', 'StockX', 'stockx.com', 'Username'],
    ['backmarket', 'Back Market', 'www.backmarket.com', 'Seller name'],
    ['reverb', 'Reverb', 'reverb.com', 'Shop name'],
    ['discogs', 'Discogs', 'www.discogs.com', 'Username'],
    ['makerplace', 'MakerPlace by Michaels', 'www.michaels.com/makerplace', 'Shop name'],
  ],
  aunz: [
    ['amazon-au', 'Amazon Australia', 'sellercentral.amazon.com.au', 'Seller ID'],
    ['ebay-au', 'eBay Australia', 'www.ebay.com.au/sh/ovw', 'Username'],
    ['catch', 'Catch', 'www.catch.com.au', 'Seller name'],
    ['kogan', 'Kogan Marketplace', 'www.kogan.com', 'Seller name'],
    ['mydeal', 'MyDeal', 'www.mydeal.com.au', 'Seller name'],
    ['everyday-market', 'Everyday Market (Woolworths)', 'www.woolworths.com.au', 'Seller name'],
    ['bigw-market', 'BIG W Market', 'www.bigw.com.au', 'Seller name'],
    ['bunnings', 'Bunnings Marketplace', 'www.bunnings.com.au', 'Seller name'],
    ['the-iconic', 'THE ICONIC', 'www.theiconic.com.au', 'Brand name'],
    ['myer-market', 'Myer Market', 'www.myer.com.au', 'Seller name'],
    ['temple-webster', 'Temple & Webster', 'www.templeandwebster.com.au', 'Supplier name'],
    ['hardtofind', 'Hardtofind', 'www.hardtofind.com.au', 'Shop name'],
    ['madeit', 'Madeit', 'www.madeit.com.au', 'Shop name'],
    ['gumtree-au', 'Gumtree Australia', 'www.gumtree.com.au', 'Username'],
    ['trademe', 'Trade Me', 'www.trademe.co.nz', 'Member name'],
    ['themarket', 'TheMarket NZ', 'themarket.com', 'Seller name'],
  ],
  social: [
    ['tiktok-shop', 'TikTok Shop', 'seller.tiktokshop.com', 'Shop ID'],
    ['instagram-shop', 'Instagram Shop', 'business.facebook.com/commerce', 'Shop name'],
    ['facebook-shop', 'Facebook Shop', 'business.facebook.com/commerce', 'Shop name'],
    ['facebook-marketplace', 'Facebook Marketplace', 'www.facebook.com/marketplace', 'Profile or Page'],
    ['pinterest-shopping', 'Pinterest Shopping', 'www.pinterest.com/business/hub', 'Account name'],
    ['youtube-shopping', 'YouTube Shopping', 'studio.youtube.com', 'Channel name'],
    ['whatnot', 'Whatnot', 'www.whatnot.com', 'Username'],
    ['whatsapp-catalogue', 'WhatsApp Business catalogue', 'business.whatsapp.com', 'Business number'],
    ['linktree-shop', 'Linktree Shop', 'linktr.ee', 'Username'],
    ['beacons', 'Beacons Store', 'beacons.ai', 'Username'],
  ],
  digital: [
    ['gumroad', 'Gumroad', 'gumroad.com/dashboard', 'Username', 'gumroad'],
    ['whop', 'Whop', 'whop.com/dashboard', 'Company name'],
    ['lemonsqueezy', 'Lemon Squeezy', 'app.lemonsqueezy.com', 'Store name'],
    ['payhip', 'Payhip', 'payhip.com', 'Username'],
    ['sellfy', 'Sellfy', 'sellfy.com', 'Store name'],
    ['stan', 'Stan Store', 'stan.store', 'Username'],
    ['kofi', 'Ko-fi Shop', 'ko-fi.com', 'Username'],
    ['buymeacoffee', 'Buy Me a Coffee', 'buymeacoffee.com', 'Username'],
    ['fourthwall', 'Fourthwall', 'fourthwall.com', 'Shop name'],
    ['podia', 'Podia', 'www.podia.com', 'Site name'],
    ['sendowl', 'SendOwl', 'www.sendowl.com', 'Account name'],
    ['thrivecart', 'ThriveCart', 'thrivecart.com', 'Account name'],
    ['samcart', 'SamCart', 'www.samcart.com', 'Account name'],
    ['paddle', 'Paddle', 'www.paddle.com', 'Seller ID'],
    ['fastspring', 'FastSpring', 'fastspring.com', 'Store name'],
    ['polar', 'Polar', 'polar.sh', 'Organisation'],
    ['edd', 'Easy Digital Downloads', 'easydigitaldownloads.com', 'Site address'],
    ['itch', 'itch.io', 'itch.io/dashboard', 'Username'],
    ['creative-market', 'Creative Market', 'creativemarket.com', 'Shop name'],
    ['envato-market', 'Envato Market', 'author.envato.com', 'Username'],
    ['notion-marketplace', 'Notion Marketplace', 'www.notion.com/marketplace', 'Creator name'],
    ['promptbase', 'PromptBase', 'promptbase.com', 'Username'],
  ],
  courses: [
    ['kajabi', 'Kajabi', 'app.kajabi.com', 'Site name'],
    ['teachable', 'Teachable', 'teachable.com', 'School name'],
    ['thinkific', 'Thinkific', 'www.thinkific.com', 'Site name'],
    ['learnworlds', 'LearnWorlds', 'www.learnworlds.com', 'School name'],
    ['udemy', 'Udemy', 'www.udemy.com/instructor', 'Instructor name'],
    ['skillshare', 'Skillshare', 'www.skillshare.com', 'Teacher name'],
    ['maven', 'Maven', 'maven.com', 'Instructor name'],
    ['skool', 'Skool', 'www.skool.com', 'Group name'],
    ['circle', 'Circle', 'circle.so', 'Community name'],
    ['mighty', 'Mighty Networks', 'www.mightynetworks.com', 'Network name'],
    ['patreon', 'Patreon', 'www.patreon.com', 'Page name'],
    ['substack', 'Substack', 'substack.com', 'Publication'],
    ['memberful', 'Memberful', 'memberful.com', 'Site name'],
  ],
  launch: [
    ['clickbank', 'ClickBank', 'accounts.clickbank.com', 'Nickname'],
    ['jvzoo', 'JVZoo', 'www.jvzoo.com', 'Seller name'],
    ['warriorplus', 'WarriorPlus', 'warriorplus.com', 'Vendor name'],
    ['digistore24', 'Digistore24', 'www.digistore24.com', 'Vendor ID'],
    ['paykickstart', 'PayKickstart', 'paykickstart.com', 'Account name'],
    ['appsumo', 'AppSumo', 'sell.appsumo.com', 'Partner name'],
    ['pitchground', 'PitchGround', 'pitchground.com', 'Partner name'],
    ['dealify', 'Dealify', 'dealify.com', 'Partner name'],
    ['stacksocial', 'StackSocial', 'stacksocial.com', 'Vendor name'],
  ],
  trading: [
    ['tradingview', 'TradingView', 'www.tradingview.com', 'Username'],
    ['ninjatrader-ecosystem', 'NinjaTrader Ecosystem', 'ninjatraderecosystem.com', 'Vendor name'],
    ['mql5', 'MQL5 Market', 'www.mql5.com/en/market', 'Seller name'],
    ['ctrader-store', 'cTrader Store', 'ctrader.com', 'Username'],
    ['tradestation-store', 'TradeStation TradingApp Store', 'tradestation.tradingappstore.com', 'Developer name'],
    ['collective2', 'Collective2', 'collective2.com', 'Strategy name'],
    ['signalstart', 'SignalStart', 'www.signalstart.com', 'Provider name'],
    ['zulutrade', 'ZuluTrade', 'www.zulutrade.com', 'Leader name'],
    ['darwinex', 'Darwinex', 'www.darwinex.com', 'DARWIN name'],
  ],
  apps: [
    ['app-store', 'Apple App Store', 'appstoreconnect.apple.com', 'Team name'],
    ['google-play', 'Google Play', 'play.google.com/console', 'Developer name'],
    ['microsoft-store', 'Microsoft Store', 'partner.microsoft.com', 'Publisher name'],
    ['chrome-web-store', 'Chrome Web Store', 'chrome.google.com/webstore/devconsole', 'Publisher name'],
    ['shopify-app-store', 'Shopify App Store', 'partners.shopify.com', 'Partner name'],
    ['woo-marketplace', 'WooCommerce Marketplace', 'woocommerce.com', 'Vendor name'],
    ['wordpress-plugins', 'WordPress.org plugins', 'wordpress.org/plugins', 'Username'],
    ['wix-app-market', 'Wix App Market', 'dev.wix.com', 'Developer name'],
    ['codecanyon', 'CodeCanyon', 'codecanyon.net', 'Username'],
    ['github-marketplace', 'GitHub Marketplace', 'github.com/marketplace', 'Organisation'],
    ['atlassian-marketplace', 'Atlassian Marketplace', 'marketplace.atlassian.com', 'Vendor name'],
    ['salesforce-appexchange', 'Salesforce AppExchange', 'appexchange.salesforce.com', 'Partner name'],
    ['hubspot-marketplace', 'HubSpot Marketplace', 'ecosystem.hubspot.com/marketplace', 'Provider name'],
    ['aws-marketplace', 'AWS Marketplace', 'aws.amazon.com/marketplace', 'Seller name'],
    ['rapidapi', 'RapidAPI', 'rapidapi.com', 'Provider name'],
    ['figma-community', 'Figma Community', 'www.figma.com/community', 'Creator name'],
    ['setapp', 'Setapp', 'setapp.com', 'Developer name'],
    ['steam', 'Steam', 'partner.steamgames.com', 'Partner name'],
  ],
  books: [
    ['kdp', 'Amazon KDP', 'kdp.amazon.com', 'Author name'],
    ['apple-books', 'Apple Books', 'authors.apple.com', 'Author name'],
    ['kobo', 'Kobo Writing Life', 'www.kobo.com/writinglife', 'Author name'],
    ['google-play-books', 'Google Play Books', 'play.google.com/books/publish', 'Publisher name'],
    ['bn-press', 'Barnes & Noble Press', 'press.barnesandnoble.com', 'Author name'],
    ['draft2digital', 'Draft2Digital', 'www.draft2digital.com', 'Author name'],
    ['ingramspark', 'IngramSpark', 'www.ingramspark.com', 'Publisher name'],
    ['lulu', 'Lulu', 'www.lulu.com', 'Author name'],
    ['blurb', 'Blurb', 'www.blurb.com', 'Author name'],
    ['bookbaby', 'BookBaby', 'www.bookbaby.com', 'Author name'],
    ['acx', 'Audible (ACX)', 'www.acx.com', 'Author name'],
    ['findaway', 'Spotify for Authors (Findaway Voices)', 'findawayvoices.com', 'Author name'],
    ['bandcamp', 'Bandcamp', 'bandcamp.com', 'Artist name'],
  ],
  pod: [
    ['redbubble', 'Redbubble', 'www.redbubble.com', 'Username'],
    ['teepublic', 'TeePublic', 'www.teepublic.com', 'Username'],
    ['zazzle', 'Zazzle', 'www.zazzle.com', 'Store name'],
    ['society6', 'Society6', 'society6.com', 'Username'],
    ['spring', 'Spring (Teespring)', 'teespring.com', 'Store name'],
    ['merch-on-demand', 'Amazon Merch on Demand', 'merch.amazon.com', 'Account name'],
    ['printful', 'Printful', 'www.printful.com/dashboard', 'Store name'],
    ['printify', 'Printify', 'printify.com/app', 'Store name'],
    ['gelato', 'Gelato', 'www.gelato.com', 'Store name'],
    ['spreadshirt', 'Spreadshirt', 'www.spreadshirt.com', 'Shop name'],
    ['threadless', 'Threadless', 'www.threadless.com', 'Shop name'],
    ['bonfire', 'Bonfire', 'www.bonfire.com', 'Store name'],
    ['fine-art-america', 'Fine Art America', 'fineartamerica.com', 'Artist name'],
    ['cafepress', 'CafePress', 'www.cafepress.com', 'Shop name'],
    ['displate', 'Displate', 'displate.com', 'Artist name'],
    ['inprnt', 'INPRNT', 'www.inprnt.com', 'Artist name'],
  ],
  creative: [
    ['shutterstock', 'Shutterstock', 'submit.shutterstock.com', 'Contributor name'],
    ['adobe-stock', 'Adobe Stock', 'contributor.stock.adobe.com', 'Contributor name'],
    ['getty-istock', 'Getty Images and iStock', 'esp.gettyimages.com', 'Contributor name'],
    ['pond5', 'Pond5', 'www.pond5.com', 'Artist name'],
    ['alamy', 'Alamy', 'www.alamy.com', 'Contributor name'],
    ['dreamstime', 'Dreamstime', 'www.dreamstime.com', 'Username'],
    ['freepik', 'Freepik', 'contributor.freepik.com', 'Contributor name'],
    ['canva-creators', 'Canva Creators', 'www.canva.com/creators', 'Creator name'],
    ['creative-fabrica', 'Creative Fabrica', 'www.creativefabrica.com', 'Shop name'],
    ['design-bundles', 'Design Bundles', 'designbundles.net', 'Store name'],
    ['ui8', 'UI8', 'ui8.net', 'Author name'],
    ['motion-array', 'Motion Array', 'motionarray.com', 'Producer name'],
    ['audiojungle', 'AudioJungle', 'audiojungle.net', 'Username'],
    ['beatstars', 'BeatStars', 'www.beatstars.com', 'Producer name'],
    ['artstation', 'ArtStation Marketplace', 'www.artstation.com/marketplace', 'Username'],
    ['unity-asset-store', 'Unity Asset Store', 'publisher.unity.com', 'Publisher name'],
    ['fab', 'Fab (Epic Games)', 'www.fab.com', 'Seller name'],
    ['turbosquid', 'TurboSquid', 'www.turbosquid.com', 'Artist name'],
    ['cgtrader', 'CGTrader', 'www.cgtrader.com', 'Username'],
    ['cults3d', 'Cults 3D', 'cults3d.com', 'Username'],
  ],
  wholesale: [
    ['alibaba', 'Alibaba', 'seller.alibaba.com', 'Company name'],
    ['faire', 'Faire', 'www.faire.com/brand-portal', 'Brand name'],
    ['ankorstore', 'Ankorstore', 'www.ankorstore.com', 'Brand name'],
    ['creoate', 'CREOATE', 'www.creoate.com', 'Brand name'],
    ['joor', 'JOOR', 'www.joor.com', 'Brand name'],
    ['amazon-business', 'Amazon Business', 'business.amazon.com', 'Seller ID'],
    ['dhgate', 'DHgate', 'seller.dhgate.com', 'Seller ID'],
    ['global-sources', 'Global Sources', 'www.globalsources.com', 'Supplier name'],
    ['made-in-china', 'Made-in-China', 'www.made-in-china.com', 'Supplier name'],
    ['indiamart', 'IndiaMART', 'seller.indiamart.com', 'Company name'],
  ],
  services: [
    ['fiverr', 'Fiverr', 'www.fiverr.com', 'Username'],
    ['upwork', 'Upwork', 'www.upwork.com', 'Profile name'],
    ['freelancer', 'Freelancer', 'www.freelancer.com', 'Username'],
    ['peopleperhour', 'PeoplePerHour', 'www.peopleperhour.com', 'Username'],
    ['contra', 'Contra', 'contra.com', 'Username'],
    ['99designs', '99designs', '99designs.com', 'Designer name'],
    ['legiit', 'Legiit', 'legiit.com', 'Username'],
    ['seoclerks', 'SEOClerks', 'www.seoclerks.com', 'Username'],
    ['airtasker', 'Airtasker', 'www.airtasker.com', 'Profile name'],
    ['hipages', 'hipages', 'hipages.com.au', 'Business name'],
    ['oneflare', 'Oneflare', 'www.oneflare.com.au', 'Business name'],
    ['serviceseeking', 'ServiceSeeking', 'www.serviceseeking.com.au', 'Business name'],
    ['thumbtack', 'Thumbtack', 'www.thumbtack.com', 'Business name'],
    ['taskrabbit', 'Taskrabbit', 'www.taskrabbit.com', 'Profile name'],
    ['bark', 'Bark', 'www.bark.com', 'Business name'],
  ],
  events: [
    ['eventbrite', 'Eventbrite', 'www.eventbrite.com', 'Organiser name'],
    ['humanitix', 'Humanitix', 'humanitix.com', 'Host name'],
    ['ticket-tailor', 'Ticket Tailor', 'www.tickettailor.com', 'Box office name'],
    ['viator', 'Viator', 'supplier.viator.com', 'Supplier name'],
    ['getyourguide', 'GetYourGuide', 'supplier.getyourguide.com', 'Supplier name'],
    ['klook', 'Klook', 'www.klook.com', 'Merchant name'],
    ['airbnb-experiences', 'Airbnb Experiences', 'www.airbnb.com/host/experiences', 'Host name'],
    ['fresha', 'Fresha', 'www.fresha.com', 'Business name'],
    ['mindbody', 'Mindbody', 'www.mindbodyonline.com', 'Business name'],
    ['classpass', 'ClassPass', 'classpass.com', 'Business name'],
  ],
  local: [
    ['craigslist', 'Craigslist', 'www.craigslist.org', 'Account'],
    ['offerup', 'OfferUp', 'offerup.com', 'Username'],
    ['nextdoor', 'Nextdoor', 'nextdoor.com', 'Business page'],
    ['kijiji', 'Kijiji', 'www.kijiji.ca', 'Username'],
    ['carousell', 'Carousell', 'www.carousell.com', 'Username'],
    ['olx', 'OLX', 'www.olx.com', 'Username'],
    ['locanto', 'Locanto', 'www.locanto.com', 'Username'],
    ['groupon', 'Groupon', 'www.groupon.com/merchant', 'Merchant name'],
  ],
};

export const STORE_PLATFORMS: StorePlatform[] = Object.entries(PLATFORM_ROWS).flatMap(([group, rows]) =>
  rows.map(([key, name, url, idLabel, connect]) => ({
    key, name, group, url: url ? `https://${url}` : '', idLabel: idLabel || 'Account name', ...(connect ? { connect } : {}),
  }))
);

const BY_KEY = new Map(STORE_PLATFORMS.map(p => [p.key, p]));
const GROUP_BY_ID = new Map(STORE_GROUPS.map(g => [g.id, g]));

export const CUSTOM_PLATFORM = 'custom';

export function isStorePlatform(key: unknown): boolean {
  return typeof key === 'string' && (key === CUSTOM_PLATFORM || BY_KEY.has(key));
}

/** The platform behind a store row. A custom one borrows the name and group the user gave it. */
export function storePlatformOf(key: string, customName = '', customGroup = ''): StorePlatform {
  const known = BY_KEY.get(key);
  if (known) return known;
  return { key: CUSTOM_PLATFORM, name: customName || 'Other store', group: GROUP_BY_ID.has(customGroup) ? customGroup : 'own', url: '', idLabel: 'Account name' };
}

export function storeGroupOf(id: string): StoreGroup {
  return GROUP_BY_ID.get(id) || STORE_GROUPS[0];
}

/** The asset scanner's shop names (lib/assets/kinds.ts) that mean the same platform here. */
export const ASSET_SHOP_TO_STORE: Record<string, string> = {
  shopify: 'shopify', etsy: 'etsy', amazon: 'amazon', ebay: 'ebay', gumroad: 'gumroad', whop: 'whop',
  bigcartel: 'bigcartel', redbubble: 'redbubble',
};

export const STORE_STATUSES = ['Planned', 'Setting up', 'Under review', 'Live', 'Paused', 'Suspended', 'Closed'] as const;
export type StoreStatus = (typeof STORE_STATUSES)[number];

export const STORE_STATUS_COLOR: Record<string, string> = {
  'Planned': '#888888', 'Setting up': '#04AAE8', 'Under review': '#ff8c00', 'Live': '#A8CF45',
  'Paused': '#9aa0a6', 'Suspended': '#ff4d4d', 'Closed': '#555555',
};

export const LISTING_STATUSES = ['planned', 'live', 'paused'] as const;
export type ListingStatus = (typeof LISTING_STATUSES)[number];

export const CURRENCIES = ['USD', 'AUD', 'NZD', 'GBP', 'EUR', 'CAD', 'SGD', 'JPY', 'INR', 'ZAR', 'AED', 'HKD', 'MXN', 'BRL', 'SEK', 'CHF', 'PLN'] as const;
