import type { CategoryId } from './categories'

// Turns bank text like "PRESTO APPL/QSWB12 TORONTO ON" into a name and a category.
// When several keywords match, the longest one wins, because it is the more specific one.
// If none does, the words in the name decide: GRILL is food, PHARMACY is health.

type Rule = [keyword: string, category: CategoryId, name: string]

const RULES: Rule[] = [
  // Eating out
  ['UBEREATS', 'eating', 'Uber Eats'], ['UBER EATS', 'eating', 'Uber Eats'], ['UBER *EATS', 'eating', 'Uber Eats'], ['UBER* EATS', 'eating', 'Uber Eats'],
  ['SKIPTHEDISHES', 'eating', 'SkipTheDishes'], ['SKIP THE DISHES', 'eating', 'SkipTheDishes'], ['DOORDASH', 'eating', 'DoorDash'], ['MCDONALD', 'eating', 'McDonald\u2019s'],
  ['TIM HORTONS', 'eating', 'Tim Hortons'], ['STARBUCKS', 'eating', 'Starbucks'], ['SECOND CUP', 'eating', 'Second Cup'], ['SHAKE SHACK', 'eating', 'Shake Shack'],
  ['RAISING CANES', 'eating', 'Raising Cane\u2019s'], ['CHIPOTLE', 'eating', 'Chipotle'], ['KFC', 'eating', 'KFC'], ['TACO BELL', 'eating', 'Taco Bell'],
  ['POPEYES', 'eating', 'Popeyes'], ['WENDYS', 'eating', 'Wendy\u2019s'], ['BURGER KING', 'eating', 'Burger King'], ['A&W', 'eating', 'A&W'], ['HARVEYS', 'eating', 'Harvey\u2019s'],
  ['FIVE GUYS', 'eating', 'Five Guys'], ['SUBWAY', 'eating', 'Subway'], ['OSMOWS', 'eating', 'Osmow\u2019s'], ['MARY BROWN', 'eating', 'Mary Brown\u2019s'], ['CHICK-FIL-A', 'eating', 'Chick-fil-A'],
  ['JOLLIBEE', 'eating', 'Jollibee'], ['NANDOS', 'eating', 'Nando\u2019s'], ['FRESHII', 'eating', 'Freshii'], ['BARBURRITO', 'eating', 'barBURRITO'], ['QUESADA', 'eating', 'Quesada'],
  ['SWISS CHALET', 'eating', 'Swiss Chalet'], ['JACK ASTOR', 'eating', 'Jack Astor\u2019s'], ['MOXIES', 'eating', 'Moxies'], ['CACTUS CLUB', 'eating', 'Cactus Club'], ['BOOSTER JUICE', 'eating', 'Booster Juice'],
  ['DAIRY QUEEN', 'eating', 'Dairy Queen'], ['CHATIME', 'eating', 'Chatime'], ['GONG CHA', 'eating', 'Gong cha'], ['KRISPY KREME', 'eating', 'Krispy Kreme'], ['CINNABON', 'eating', 'Cinnabon'],
  ['CRUMBL', 'eating', 'Crumbl'], ['DAVES HOT CHICKEN', 'eating', 'Dave\u2019s Hot Chicken'], ['7-ELEVEN', 'eating', '7-Eleven'], ['INS MARKET', 'eating', 'INS Market'], ['CASINO DINING', 'eating', ''],
  // Groceries
  ['T&T', 'groceries', 'T&T'], ['HMART', 'groceries', 'H Mart'], ['H MART', 'groceries', 'H Mart'], ['SOBEYS', 'groceries', 'Sobeys'], ['LOBLAW', 'groceries', 'Loblaws'],
  ['LONGO', 'groceries', 'Longo\u2019s'], ['COSTCO', 'groceries', 'Costco'], ['NO FRILLS', 'groceries', 'No Frills'], ['FARM BOY', 'groceries', 'Farm Boy'], ['FRESHCO', 'groceries', 'FreshCo'],
  ['FOOD BASICS', 'groceries', 'Food Basics'], ['WHOLE FOODS', 'groceries', 'Whole Foods'], ['SUPERSTORE', 'groceries', 'Superstore'], ['FORTINOS', 'groceries', 'Fortinos'], ['ZEHRS', 'groceries', 'Zehrs'],
  ['METRO', 'groceries', 'Metro'], ['BULK BARN', 'groceries', 'Bulk Barn'], ['SAFEWAY', 'groceries', 'Safeway'], ['ADONIS', 'groceries', 'Adonis'], ['INSTACART', 'groceries', 'Instacart'], ['RABBA', 'groceries', 'Rabba'],
  // Getting around
  ['PRESTO', 'transit', 'PRESTO'], ['UBERTRIP', 'transit', 'Uber'], ['UBER *TRIP', 'transit', 'Uber'], ['UBER* TRIP', 'transit', 'Uber'], ['UBER TRIP', 'transit', 'Uber'],
  ['UBERBUSINE', 'transit', 'Uber'], ['UBER', 'transit', 'Uber'], ['LYFT', 'transit', 'Lyft'], ['TTC', 'transit', 'TTC'], ['GO TRANSIT', 'transit', 'GO Transit'], ['METROLINX', 'transit', 'Metrolinx'],
  ['UP EXPRESS', 'transit', 'UP Express'], ['VIA RAIL', 'transit', 'VIA Rail'], ['ESSO', 'transit', 'Esso'], ['PETRO-CANADA', 'transit', 'Petro-Canada'], ['SHELL', 'transit', 'Shell'], ['ULTRAMAR', 'transit', 'Ultramar'],
  ['CIRCLE K', 'transit', 'Circle K'], ['GREEN P', 'transit', 'Green P'], ['IMPARK', 'transit', 'Impark'], ['407 ETR', 'transit', '407 ETR'], ['BIKE SHARE', 'transit', 'Bike Share'], ['AIR CANADA', 'transit', 'Air Canada'],
  ['WESTJET', 'transit', 'WestJet'], ['FLIXBUS', 'transit', 'FlixBus'],
  // Subscriptions, tech and phone
  ['ANTHROPIC', 'subs', 'Claude'], ['CLAUDE', 'subs', 'Claude'], ['OPENAI', 'subs', 'OpenAI'], ['CHATGPT', 'subs', 'ChatGPT'], ['APPLE.COM/BILL', 'subs', 'Apple'], ['BELL MEDIA', 'subs', 'Bell Media'],
  ['CHESS.COM', 'subs', 'Chess.com'], ['FISH.AUDIO', 'subs', 'Fish Audio'], ['ELEVENLABS', 'subs', 'ElevenLabs'], ['NETFLIX', 'subs', 'Netflix'], ['SPOTIFY', 'subs', 'Spotify'], ['DISNEY PLUS', 'subs', 'Disney+'],
  ['DISNEYPLUS', 'subs', 'Disney+'], ['CRAVE', 'subs', 'Crave'], ['YOUTUBE', 'subs', 'YouTube'], ['GOOGLE', 'subs', 'Google'], ['PRIME VIDEO', 'subs', 'Prime Video'], ['AMAZON PRIME', 'subs', 'Amazon Prime'],
  ['PRIME MEMBER', 'subs', 'Amazon Prime'], ['AMAZON WEB', 'subs', 'AWS'], ['AWS', 'subs', 'AWS'], ['GITHUB', 'subs', 'GitHub'], ['CLOUDFLARE', 'subs', 'Cloudflare'], ['VERCEL', 'subs', 'Vercel'], ['CURSOR', 'subs', 'Cursor'],
  ['NOTION', 'subs', 'Notion'], ['FIGMA', 'subs', 'Figma'], ['ADOBE', 'subs', 'Adobe'], ['MICROSOFT', 'subs', 'Microsoft'], ['DROPBOX', 'subs', 'Dropbox'], ['DUOLINGO', 'subs', 'Duolingo'], ['PATREON', 'subs', 'Patreon'],
  ['DISCORD', 'subs', 'Discord'], ['TWITCH', 'subs', 'Twitch'], ['ROGERS', 'subs', 'Rogers'], ['TELUS', 'subs', 'Telus'], ['BELL CANADA', 'subs', 'Bell'], ['FIDO', 'subs', 'Fido'], ['KOODO', 'subs', 'Koodo'],
  ['FREEDOM MOBILE', 'subs', 'Freedom Mobile'], ['PUBLIC MOBILE', 'subs', 'Public Mobile'],
  // Shopping
  ['AMAZON', 'shopping', 'Amazon'], ['AMZN', 'shopping', 'Amazon'], ['WALMART', 'shopping', 'Walmart'], ['BAMBULAB', 'shopping', 'Bambu Lab'], ['BAMBU LAB', 'shopping', 'Bambu Lab'], ['UNIQLO', 'shopping', 'Uniqlo'],
  ['JD SPORTS', 'shopping', 'JD Sports'], ['HM CA', 'shopping', 'H&M'], ['H&M', 'shopping', 'H&M'], ['ZARA', 'shopping', 'Zara'], ['NIKE', 'shopping', 'Nike'], ['ADIDAS', 'shopping', 'Adidas'], ['FOOT LOCKER', 'shopping', 'Foot Locker'],
  ['LULULEMON', 'shopping', 'Lululemon'], ['ARITZIA', 'shopping', 'Aritzia'], ['OLD NAVY', 'shopping', 'Old Navy'], ['WINNERS', 'shopping', 'Winners'], ['MARSHALLS', 'shopping', 'Marshalls'], ['HOMESENSE', 'shopping', 'HomeSense'],
  ['SEPHORA', 'shopping', 'Sephora'], ['SPORT CHEK', 'shopping', 'Sport Chek'], ['DECATHLON', 'shopping', 'Decathlon'], ['BEST BUY', 'shopping', 'Best Buy'], ['APPLE STORE', 'shopping', 'Apple Store'], ['APPLE.COM/CA', 'shopping', 'Apple'], ['GAP', 'shopping', 'Gap'], ['CANADA COMPUTERS', 'shopping', 'Canada Computers'],
  ['MEMORY EXPRESS', 'shopping', 'Memory Express'], ['DIGIKEY', 'shopping', 'DigiKey'], ['DIGI-KEY', 'shopping', 'DigiKey'], ['MOUSER', 'shopping', 'Mouser'], ['ADAFRUIT', 'shopping', 'Adafruit'], ['PISHOP', 'shopping', 'PiShop'],
  ['ALIEXPRESS', 'shopping', 'AliExpress'], ['EBAY', 'shopping', 'eBay'], ['ETSY', 'shopping', 'Etsy'], ['TEMU', 'shopping', 'Temu'], ['SHEIN', 'shopping', 'Shein'], ['IKEA', 'shopping', 'IKEA'], ['HOME DEPOT', 'shopping', 'Home Depot'],
  ['HOME HARDWARE', 'shopping', 'Home Hardware'], ['LOWES', 'shopping', 'Lowe\u2019s'], ['RONA', 'shopping', 'RONA'], ['INDIGO', 'shopping', 'Indigo'], ['MICHAELS', 'shopping', 'Michaels'], ['MINISO', 'shopping', 'Miniso'], ['MUJI', 'shopping', 'Muji'],
  ['DOLLARAMA', 'shopping', 'Dollarama'], ['DOLLAR TREE', 'shopping', 'Dollar Tree'], ['STAPLES', 'shopping', 'Staples'], ['CANADIAN TIRE', 'shopping', 'Canadian Tire'], ['CANADIAN TIRE GAS', 'transit', 'Canadian Tire Gas'], ['LEGO', 'shopping', 'LEGO'],
  // Fun
  ['CINEPLEX', 'fun', 'Cineplex'], ['FAMOUS PLAYER', 'fun', 'Famous Players'], ['TOPGOLF', 'fun', 'Topgolf'], ['STEAMGAMES', 'fun', 'Steam'], ['STEAM', 'fun', 'Steam'], ['PLAYSTATION', 'fun', 'PlayStation'], ['NINTENDO', 'fun', 'Nintendo'],
  ['XBOX', 'fun', 'Xbox'], ['EPIC GAMES', 'fun', 'Epic Games'], ['ROBLOX', 'fun', 'Roblox'], ['MINECRAFT', 'fun', 'Minecraft'], ['TICKETMASTER', 'fun', 'Ticketmaster'], ['EVENTBRITE', 'fun', 'Eventbrite'], ['REC ROOM', 'fun', 'The Rec Room'],
  ['CANADAS WONDERLAND', 'fun', 'Canada\u2019s Wonderland'], ['GAMESTOP', 'fun', 'GameStop'],
  // Health and fitness
  ['SHOPPERS', 'health', 'Shoppers'], ['SDM', 'health', 'Shoppers'], ['CVS', 'health', 'CVS'], ['REXALL', 'health', 'Rexall'], ['PHARMAPRIX', 'health', 'Pharmaprix'], ['LIFELABS', 'health', 'LifeLabs'],
  ['GOODLIFE', 'fitness', 'GoodLife'], ['LA FITNESS', 'fitness', 'LA Fitness'], ['PLANET FITNESS', 'fitness', 'Planet Fitness'], ['FIT4LESS', 'fitness', 'Fit4Less'], ['POPEYES SUPP', 'fitness', 'Popeye\u2019s Supplements'], ['GNC', 'fitness', 'GNC'], ['YMCA', 'fitness', 'YMCA'],
  // Fees
  ['ANNUAL FEE', 'fees', 'Annual fee'], ['CASH ADVANCE', 'fees', 'Cash advance'], ['PURCHASE INTEREST', 'fees', 'Interest'],
]

/** For places no rule knows, the words in the name usually give it away. Checked in this order. */
const WORDS: [CategoryId, string][] = [
  ['eating', 'PIZZA PIZZERIA SUSHI RAMEN CAFE CAFFE BAKERY RESTAURANT RESTO GRILL KITCHEN BURGER SHAWARMA KEBAB TACO TAQUERIA BURRITO NOODLE PHO BBQ CHICKEN WINGS POUTINE DELI DINER BISTRO BRUNCH BREAKFAST COFFEE ESPRESSO TEA BOBA JUICE SMOOTHIE GELATO DONUT DOUGHNUT BAGEL COOKIE DESSERT SANDWICH STEAKHOUSE FALAFEL HALAL CURRY THAI POKE EATERY CAFETERIA CANTEEN PATISSERIE CREPE WAFFLE VENDING'],
  ['health', 'PHARMACY PHARMACIE DRUG DRUGSTORE DENTAL DENTIST ORTHODONTIC CLINIC MEDICAL OPTICAL OPTOMETRY PHYSIO PHYSIOTHERAPY HOSPITAL'],
  ['fitness', 'GYM FITNESS YOGA PILATES CROSSFIT CLIMBING BOULDERING ATHLETIC'],
  ['fun', 'CINEMA THEATRE THEATER MOVIE ARCADE BOWLING BILLIARD KARAOKE MUSEUM ZOO AQUARIUM GAME GAMING GOLF TICKET CONCERT PAINTBALL'],
  ['transit', 'TAXI CAB PARKING TRANSIT GAS FUEL PETROLEUM TOLL AIRLINE AIRWAYS RAILWAY'],
  ['groceries', 'GROCERY GROCERIES SUPERMARKET MARKET BUTCHER PRODUCE'],
  ['shopping', 'BOOK BOOKSTORE CLOTHING SHOE FOOTWEAR JEWELLERY JEWELRY ELECTRONIC HARDWARE TOY GIFT OUTLET BOUTIQUE FASHION APPAREL HOBBY FURNITURE SPORT'],
  ['subs', 'SUBSCRIPTION SOFTWARE HOSTING WIRELESS INTERNET'],
  ['fees', 'FEE INTEREST'],
  ['other', 'BARBER SALON HAIR NAIL LAUNDRY CLEANER'],
]
const byWord = new Map<string, CategoryId>()
for (const [category, words] of WORDS) for (const w of words.split(' ')) if (!byWord.has(w)) byWord.set(w, category)
const order = WORDS.map(([c]) => c)

function guess(text: string): CategoryId | null {
  const found = text.split(/[^A-Z\u00c0-\u00dc]+/).flatMap((w) => byWord.get(w) ?? byWord.get(w.replace(/S$/, '')) ?? [])
  return found.sort((a, b) => order.indexOf(a) - order.indexOf(b))[0] ?? null
}

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
/** Short words like KFC have to stand alone, so ESSO is never found inside ESPRESSO. */
const matchers = RULES.map(([keyword, category, name]) => ({
  keyword, category, name,
  test: new RegExp(`(^|[^A-Z0-9])${escape(keyword)}${keyword.length <= 6 ? 'S?($|[^A-Z0-9])' : ''}`),
})).sort((a, b) => b.keyword.length - a.keyword.length)

const PREFIXES = /^(SQ|TST|SP|PAYPAL|PP|IC|LS|CKO|ZTL)\s*\*+\s*/
const PROVINCES = /\s+(ON|QC|BC|AB|MB|SK|NS|NB|NL|PE|YT|NT|NU)(\s+CA(N(ADA)?)?)?$/

/** Tidies a name no rule knows: drops payment prefixes, store numbers and one off codes. */
function tidy(raw: string): string {
  let s = raw.toUpperCase().replace(/\s+/g, ' ').trim().replace(PREFIXES, '').replace(PROVINCES, '')
  s = s.replace(/[/*#].*$/, (tail) => (/\d/.test(tail) ? '' : tail)) // "/QSW12", "#4411", "*A1B2"
  s = s.split(' ').filter((w, i) => i === 0 || !/\d{3,}/.test(w)).join(' ').replace(/[\s\-.,*#/]+$/, '').trim()
  const words = (s || raw.trim()).split(' ')
  return words.map((w) => (/^[A-Z]{1,2}$|&/.test(w) ? w : w.charAt(0) + w.slice(1).toLowerCase())).join(' ')
}

export type Place = { name: string; category: CategoryId | null }

export function readPlace(raw: string): Place {
  const text = raw.toUpperCase().replace(/['\u2019]/g, '').replace(/\s+/g, ' ').trim()
  const hit = matchers.find((m) => m.test.test(text))
  return { name: hit?.name || tidy(raw) || 'Unknown', category: hit?.category ?? guess(text) }
}

/** One spelling per place, used to remember how it was sorted. */
export const placeKey = (name: string) => name.toUpperCase().replace(/[^A-Z0-9&]+/g, ' ').trim()
