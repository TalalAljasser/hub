import { LOCALE, msg, t } from '../../i18n'

/**
 * Countries and currencies for the profile: names come from the browser (Intl), so
 * they're in the app's language and there's no big list to keep up to date.
 */

/** ISO 3166 country → the currency people there usually pay in (ISO 4217). */
const CURRENCY_BY_COUNTRY: Record<string, string> = {
  AD: 'EUR', AE: 'AED', AF: 'AFN', AG: 'XCD', AI: 'XCD', AL: 'ALL', AM: 'AMD', AO: 'AOA', AR: 'ARS', AS: 'USD',
  AT: 'EUR', AU: 'AUD', AW: 'AWG', AX: 'EUR', AZ: 'AZN', BA: 'BAM', BB: 'BBD', BD: 'BDT', BE: 'EUR', BF: 'XOF',
  BG: 'EUR', BH: 'BHD', BI: 'BIF', BJ: 'XOF', BL: 'EUR', BM: 'BMD', BN: 'BND', BO: 'BOB', BQ: 'USD', BR: 'BRL',
  BS: 'BSD', BT: 'BTN', BW: 'BWP', BY: 'BYN', BZ: 'BZD', CA: 'CAD', CC: 'AUD', CD: 'CDF', CF: 'XAF', CG: 'XAF',
  CH: 'CHF', CI: 'XOF', CK: 'NZD', CL: 'CLP', CM: 'XAF', CN: 'CNY', CO: 'COP', CR: 'CRC', CU: 'CUP', CV: 'CVE',
  CW: 'XCG', CX: 'AUD', CY: 'EUR', CZ: 'CZK', DE: 'EUR', DJ: 'DJF', DK: 'DKK', DM: 'XCD', DO: 'DOP', DZ: 'DZD',
  EC: 'USD', EE: 'EUR', EG: 'EGP', ER: 'ERN', ES: 'EUR', ET: 'ETB', FI: 'EUR', FJ: 'FJD', FK: 'FKP', FM: 'USD',
  FO: 'DKK', FR: 'EUR', GA: 'XAF', GB: 'GBP', GD: 'XCD', GE: 'GEL', GF: 'EUR', GG: 'GBP', GH: 'GHS', GI: 'GIP',
  GL: 'DKK', GM: 'GMD', GN: 'GNF', GP: 'EUR', GQ: 'XAF', GR: 'EUR', GT: 'GTQ', GU: 'USD', GW: 'XOF', GY: 'GYD',
  HK: 'HKD', HN: 'HNL', HR: 'EUR', HT: 'HTG', HU: 'HUF', ID: 'IDR', IE: 'EUR', IL: 'ILS', IM: 'GBP', IN: 'INR',
  IQ: 'IQD', IR: 'IRR', IS: 'ISK', IT: 'EUR', JE: 'GBP', JM: 'JMD', JO: 'JOD', JP: 'JPY', KE: 'KES', KG: 'KGS',
  KH: 'KHR', KI: 'AUD', KM: 'KMF', KN: 'XCD', KR: 'KRW', KW: 'KWD', KY: 'KYD', KZ: 'KZT', LA: 'LAK', LB: 'LBP',
  LC: 'XCD', LI: 'CHF', LK: 'LKR', LR: 'LRD', LS: 'LSL', LT: 'EUR', LU: 'EUR', LV: 'EUR', LY: 'LYD', MA: 'MAD',
  MC: 'EUR', MD: 'MDL', ME: 'EUR', MF: 'EUR', MG: 'MGA', MH: 'USD', MK: 'MKD', ML: 'XOF', MM: 'MMK', MN: 'MNT',
  MO: 'MOP', MP: 'USD', MQ: 'EUR', MR: 'MRU', MS: 'XCD', MT: 'EUR', MU: 'MUR', MV: 'MVR', MW: 'MWK', MX: 'MXN',
  MY: 'MYR', MZ: 'MZN', NA: 'NAD', NC: 'XPF', NE: 'XOF', NF: 'AUD', NG: 'NGN', NI: 'NIO', NL: 'EUR', NO: 'NOK',
  NP: 'NPR', NR: 'AUD', NU: 'NZD', NZ: 'NZD', OM: 'OMR', PA: 'USD', PE: 'PEN', PF: 'XPF', PG: 'PGK', PH: 'PHP',
  PK: 'PKR', PL: 'PLN', PM: 'EUR', PR: 'USD', PS: 'ILS', PT: 'EUR', PW: 'USD', PY: 'PYG', QA: 'QAR', RE: 'EUR',
  RO: 'RON', RS: 'RSD', RU: 'RUB', RW: 'RWF', SA: 'SAR', SB: 'SBD', SC: 'SCR', SD: 'SDG', SE: 'SEK', SG: 'SGD',
  SH: 'SHP', SI: 'EUR', SK: 'EUR', SL: 'SLE', SM: 'EUR', SN: 'XOF', SO: 'SOS', SR: 'SRD', SS: 'SSP', ST: 'STN',
  SV: 'USD', SX: 'XCG', SY: 'SYP', SZ: 'SZL', TC: 'USD', TD: 'XAF', TG: 'XOF', TH: 'THB', TJ: 'TJS', TL: 'USD',
  TM: 'TMT', TN: 'TND', TO: 'TOP', TR: 'TRY', TT: 'TTD', TV: 'AUD', TW: 'TWD', TZ: 'TZS', UA: 'UAH', UG: 'UGX',
  US: 'USD', UY: 'UYU', UZ: 'UZS', VA: 'EUR', VC: 'XCD', VE: 'VES', VG: 'USD', VI: 'USD', VN: 'VND', VU: 'VUV',
  WF: 'XPF', WS: 'WST', XK: 'EUR', YE: 'YER', YT: 'EUR', ZA: 'ZAR', ZM: 'ZMW', ZW: 'USD',
}

/**
 * Country → its IANA time zones (the part after the area, e.g. 'Europe/Paris'), for a
 * first guess at the country when there's nothing better. Main zones only, plus a few
 * older names browsers still report (Asia/Calcutta, Asia/Saigon…).
 */
const ZONES_BY_COUNTRY: Record<string, string> = {
  AD: 'Europe/Andorra', AE: 'Asia/Dubai', AF: 'Asia/Kabul', AG: 'America/Antigua', AI: 'America/Anguilla',
  AL: 'Europe/Tirane', AM: 'Asia/Yerevan', AO: 'Africa/Luanda', AS: 'Pacific/Pago_Pago', AT: 'Europe/Vienna',
  AR: 'America/Buenos_Aires America/Cordoba America/Mendoza',
  AU: 'Australia/Sydney Australia/Melbourne Australia/Brisbane Australia/Perth Australia/Adelaide Australia/Darwin Australia/Hobart Australia/Canberra Australia/Lord_Howe Australia/Broken_Hill Australia/Lindeman Australia/Eucla',
  AW: 'America/Aruba', AX: 'Europe/Mariehamn', AZ: 'Asia/Baku', BA: 'Europe/Sarajevo', BB: 'America/Barbados',
  BD: 'Asia/Dhaka Asia/Dacca', BE: 'Europe/Brussels', BF: 'Africa/Ouagadougou', BG: 'Europe/Sofia', BH: 'Asia/Bahrain',
  BI: 'Africa/Bujumbura', BJ: 'Africa/Porto-Novo', BL: 'America/St_Barthelemy', BM: 'Atlantic/Bermuda', BN: 'Asia/Brunei',
  BO: 'America/La_Paz', BQ: 'America/Kralendijk',
  BR: 'America/Sao_Paulo America/Noronha America/Belem America/Fortaleza America/Recife America/Araguaina America/Maceio America/Bahia America/Campo_Grande America/Cuiaba America/Santarem America/Porto_Velho America/Boa_Vista America/Manaus America/Eirunepe America/Rio_Branco',
  BS: 'America/Nassau', BT: 'Asia/Thimphu', BW: 'Africa/Gaborone', BY: 'Europe/Minsk', BZ: 'America/Belize',
  CA: 'America/Toronto America/Montreal America/Vancouver America/Edmonton America/Winnipeg America/Halifax America/St_Johns America/Regina America/Moncton America/Glace_Bay America/Goose_Bay America/Iqaluit America/Whitehorse America/Yellowknife America/Dawson_Creek America/Fort_Nelson America/Swift_Current America/Rankin_Inlet America/Cambridge_Bay America/Inuvik America/Creston America/Dawson America/Atikokan America/Blanc-Sablon',
  CC: 'Indian/Cocos', CD: 'Africa/Kinshasa Africa/Lubumbashi', CF: 'Africa/Bangui', CG: 'Africa/Brazzaville',
  CH: 'Europe/Zurich', CI: 'Africa/Abidjan', CK: 'Pacific/Rarotonga', CL: 'America/Santiago America/Punta_Arenas Pacific/Easter',
  CM: 'Africa/Douala', CN: 'Asia/Shanghai Asia/Urumqi Asia/Chongqing Asia/Harbin', CO: 'America/Bogota', CR: 'America/Costa_Rica',
  CU: 'America/Havana', CV: 'Atlantic/Cape_Verde', CW: 'America/Curacao', CX: 'Indian/Christmas',
  CY: 'Asia/Nicosia Asia/Famagusta Europe/Nicosia', CZ: 'Europe/Prague', DE: 'Europe/Berlin Europe/Busingen', DJ: 'Africa/Djibouti',
  DK: 'Europe/Copenhagen', DM: 'America/Dominica', DO: 'America/Santo_Domingo', DZ: 'Africa/Algiers',
  EC: 'America/Guayaquil Pacific/Galapagos', EE: 'Europe/Tallinn', EG: 'Africa/Cairo', ER: 'Africa/Asmara Africa/Asmera',
  ES: 'Europe/Madrid Africa/Ceuta Atlantic/Canary', ET: 'Africa/Addis_Ababa', FI: 'Europe/Helsinki', FJ: 'Pacific/Fiji',
  FK: 'Atlantic/Stanley', FM: 'Pacific/Chuuk Pacific/Pohnpei Pacific/Kosrae', FO: 'Atlantic/Faroe Atlantic/Faeroe', FR: 'Europe/Paris',
  GA: 'Africa/Libreville', GB: 'Europe/London Europe/Belfast', GD: 'America/Grenada', GE: 'Asia/Tbilisi', GF: 'America/Cayenne',
  GG: 'Europe/Guernsey', GH: 'Africa/Accra', GI: 'Europe/Gibraltar',
  GL: 'America/Nuuk America/Godthab America/Danmarkshavn America/Scoresbysund America/Thule',
  GM: 'Africa/Banjul', GN: 'Africa/Conakry', GP: 'America/Guadeloupe', GQ: 'Africa/Malabo', GR: 'Europe/Athens',
  GT: 'America/Guatemala', GU: 'Pacific/Guam', GW: 'Africa/Bissau', GY: 'America/Guyana', HK: 'Asia/Hong_Kong',
  HN: 'America/Tegucigalpa', HR: 'Europe/Zagreb', HT: 'America/Port-au-Prince', HU: 'Europe/Budapest',
  ID: 'Asia/Jakarta Asia/Pontianak Asia/Makassar Asia/Jayapura', IE: 'Europe/Dublin', IL: 'Asia/Jerusalem Asia/Tel_Aviv',
  IM: 'Europe/Isle_of_Man', IN: 'Asia/Kolkata Asia/Calcutta', IQ: 'Asia/Baghdad', IR: 'Asia/Tehran', IS: 'Atlantic/Reykjavik',
  IT: 'Europe/Rome', JE: 'Europe/Jersey', JM: 'America/Jamaica', JO: 'Asia/Amman', JP: 'Asia/Tokyo', KE: 'Africa/Nairobi',
  KG: 'Asia/Bishkek', KH: 'Asia/Phnom_Penh', KI: 'Pacific/Tarawa Pacific/Kanton Pacific/Enderbury Pacific/Kiritimati',
  KM: 'Indian/Comoro', KN: 'America/St_Kitts', KR: 'Asia/Seoul', KW: 'Asia/Kuwait', KY: 'America/Cayman',
  KZ: 'Asia/Almaty Asia/Qyzylorda Asia/Qostanay Asia/Aqtobe Asia/Aqtau Asia/Atyrau Asia/Oral', LA: 'Asia/Vientiane',
  LB: 'Asia/Beirut', LC: 'America/St_Lucia', LI: 'Europe/Vaduz', LK: 'Asia/Colombo', LR: 'Africa/Monrovia',
  LS: 'Africa/Maseru', LT: 'Europe/Vilnius', LU: 'Europe/Luxembourg', LV: 'Europe/Riga', LY: 'Africa/Tripoli',
  MA: 'Africa/Casablanca', MC: 'Europe/Monaco', MD: 'Europe/Chisinau', ME: 'Europe/Podgorica', MF: 'America/Marigot',
  MG: 'Indian/Antananarivo', MH: 'Pacific/Majuro Pacific/Kwajalein', MK: 'Europe/Skopje', ML: 'Africa/Bamako',
  MM: 'Asia/Yangon Asia/Rangoon', MN: 'Asia/Ulaanbaatar Asia/Hovd Asia/Choibalsan', MO: 'Asia/Macau', MP: 'Pacific/Saipan',
  MQ: 'America/Martinique', MR: 'Africa/Nouakchott', MS: 'America/Montserrat', MT: 'Europe/Malta', MU: 'Indian/Mauritius',
  MV: 'Indian/Maldives', MW: 'Africa/Blantyre',
  MX: 'America/Mexico_City America/Cancun America/Merida America/Monterrey America/Matamoros America/Chihuahua America/Ciudad_Juarez America/Ojinaga America/Mazatlan America/Bahia_Banderas America/Hermosillo America/Tijuana',
  MY: 'Asia/Kuala_Lumpur Asia/Kuching', MZ: 'Africa/Maputo', NA: 'Africa/Windhoek', NC: 'Pacific/Noumea', NE: 'Africa/Niamey',
  NF: 'Pacific/Norfolk', NG: 'Africa/Lagos', NI: 'America/Managua', NL: 'Europe/Amsterdam', NO: 'Europe/Oslo',
  NP: 'Asia/Kathmandu Asia/Katmandu', NR: 'Pacific/Nauru', NU: 'Pacific/Niue', NZ: 'Pacific/Auckland Pacific/Chatham',
  OM: 'Asia/Muscat', PA: 'America/Panama', PE: 'America/Lima', PF: 'Pacific/Tahiti Pacific/Marquesas Pacific/Gambier',
  PG: 'Pacific/Port_Moresby Pacific/Bougainville', PH: 'Asia/Manila', PK: 'Asia/Karachi', PL: 'Europe/Warsaw',
  PM: 'America/Miquelon', PR: 'America/Puerto_Rico', PS: 'Asia/Gaza Asia/Hebron', PT: 'Europe/Lisbon Atlantic/Madeira Atlantic/Azores',
  PW: 'Pacific/Palau', PY: 'America/Asuncion', QA: 'Asia/Qatar', RE: 'Indian/Reunion', RO: 'Europe/Bucharest',
  RS: 'Europe/Belgrade',
  RU: 'Europe/Moscow Europe/Kaliningrad Europe/Samara Europe/Volgograd Europe/Saratov Europe/Ulyanovsk Europe/Astrakhan Europe/Kirov Asia/Yekaterinburg Asia/Omsk Asia/Novosibirsk Asia/Barnaul Asia/Tomsk Asia/Novokuznetsk Asia/Krasnoyarsk Asia/Irkutsk Asia/Chita Asia/Yakutsk Asia/Khandyga Asia/Vladivostok Asia/Ust-Nera Asia/Magadan Asia/Sakhalin Asia/Srednekolymsk Asia/Kamchatka Asia/Anadyr',
  RW: 'Africa/Kigali', SA: 'Asia/Riyadh', SB: 'Pacific/Guadalcanal', SC: 'Indian/Mahe', SD: 'Africa/Khartoum',
  SE: 'Europe/Stockholm', SG: 'Asia/Singapore', SH: 'Atlantic/St_Helena', SI: 'Europe/Ljubljana', SK: 'Europe/Bratislava',
  SL: 'Africa/Freetown', SM: 'Europe/San_Marino', SN: 'Africa/Dakar', SO: 'Africa/Mogadishu', SR: 'America/Paramaribo',
  SS: 'Africa/Juba', ST: 'Africa/Sao_Tome', SV: 'America/El_Salvador', SX: 'America/Lower_Princes', SY: 'Asia/Damascus',
  SZ: 'Africa/Mbabane', TC: 'America/Grand_Turk', TD: 'Africa/Ndjamena', TG: 'Africa/Lome', TH: 'Asia/Bangkok',
  TJ: 'Asia/Dushanbe', TL: 'Asia/Dili', TM: 'Asia/Ashgabat', TN: 'Africa/Tunis', TO: 'Pacific/Tongatapu',
  TR: 'Europe/Istanbul Asia/Istanbul', TT: 'America/Port_of_Spain', TV: 'Pacific/Funafuti', TW: 'Asia/Taipei',
  TZ: 'Africa/Dar_es_Salaam', UA: 'Europe/Kyiv Europe/Kiev Europe/Uzhgorod Europe/Zaporozhye', UG: 'Africa/Kampala',
  US: 'America/New_York America/Chicago America/Denver America/Los_Angeles America/Phoenix America/Anchorage America/Detroit America/Boise America/Juneau America/Sitka America/Yakutat America/Nome America/Adak America/Metlakatla America/Menominee America/Indianapolis America/Louisville Pacific/Honolulu',
  UY: 'America/Montevideo', UZ: 'Asia/Tashkent Asia/Samarkand', VA: 'Europe/Vatican', VC: 'America/St_Vincent',
  VE: 'America/Caracas', VG: 'America/Tortola', VI: 'America/St_Thomas', VN: 'Asia/Ho_Chi_Minh Asia/Saigon',
  VU: 'Pacific/Efate', WF: 'Pacific/Wallis', WS: 'Pacific/Apia', YE: 'Asia/Aden', YT: 'Indian/Mayotte',
  ZA: 'Africa/Johannesburg', ZM: 'Africa/Lusaka', ZW: 'Africa/Harare',
}

/** Zones grouped under a country's own folder: America/Argentina/Salta, America/Indiana/Knox, US/Eastern… */
const ZONE_FOLDERS: [RegExp, string][] = [
  [/^America\/Argentina\//, 'AR'],
  [/^America\/(Indiana|Kentucky|North_Dakota)\//, 'US'],
  [/^US\//, 'US'],
  [/^Canada\//, 'CA'],
  [/^Australia\//, 'AU'],
  [/^Brazil\//, 'BR'],
  [/^Mexico\//, 'MX'],
  [/^Chile\//, 'CL'],
]

let countryByZone: Map<string, string> | undefined

/** The country an IANA time zone is in ('Europe/Paris' → 'FR'); '' when it isn't known. */
export function countryForTimeZone(tz: string): string {
  if (!tz) return ''
  countryByZone ??= new Map(Object.entries(ZONES_BY_COUNTRY).flatMap(([country, zones]) => zones.split(' ').map((z) => [z, country] as [string, string])))
  return countryByZone.get(tz) ?? ZONE_FOLDERS.find(([re]) => re.test(tz))?.[1] ?? ''
}

/** Currencies people pick most, shown first in the lists. */
const COMMON_CURRENCIES = ['USD', 'EUR', 'GBP', 'SAR', 'AED', 'KWD', 'QAR', 'BHD', 'OMR', 'EGP', 'TRY', 'INR', 'PKR', 'CAD', 'AUD']

export function currencyForCountry(country: string): string | undefined {
  return CURRENCY_BY_COUNTRY[country.toUpperCase()]
}

/** Every country code Hub knows. */
export function countryCodes(): string[] {
  return Object.keys(CURRENCY_BY_COUNTRY)
}

function displayNames(type: 'region' | 'currency'): Intl.DisplayNames | null {
  try {
    return new Intl.DisplayNames([LOCALE, 'en'], { type })
  } catch {
    return null
  }
}

let regionNames: Intl.DisplayNames | null | undefined
let currencyNames: Intl.DisplayNames | null | undefined

/** "GB" → "United Kingdom" (in the app's language); the code itself if unknown. */
export function countryName(code: string): string {
  if (!code) return ''
  regionNames ??= displayNames('region')
  try {
    return regionNames?.of(code.toUpperCase()) ?? code
  } catch {
    return code
  }
}

/** "GBP" → "British Pound". */
export function currencyName(code: string): string {
  if (!code) return ''
  const c = code.toUpperCase()
  currencyNames ??= displayNames('currency')
  let name = c
  try {
    name = currencyNames?.of(c) ?? c
  } catch {
    /* unknown code */
  }
  return name === c ? (NEWER_CURRENCIES[c] ? t(NEWER_CURRENCIES[c]) : c) : name
}

// Newer currencies some browsers don't have names for yet (msg() text).
const NEWER_CURRENCIES: Record<string, string> = {
  SLE: msg('Sierra Leonean Leone'),
  XCG: msg('Caribbean Guilder'),
  ZWG: msg('Zimbabwe Gold'),
  VED: msg('Venezuelan Bolívar'),
}

/** Countries sorted by name, for a picker. */
export function countryOptions(): { code: string; name: string }[] {
  return countryCodes()
    .map((code) => ({ code, name: countryName(code) }))
    .sort((a, b) => a.name.localeCompare(b.name, LOCALE))
}

/** Currency codes for a picker: `first` (e.g. the one in use), the common ones, then the rest A–Z. */
export function currencyOptions(...first: (string | undefined)[]): string[] {
  const rest = [...new Set(Object.values(CURRENCY_BY_COUNTRY))].filter((c) => !COMMON_CURRENCIES.includes(c)).sort()
  const picked = first.filter((c): c is string => !!c).map((c) => c.toUpperCase())
  return [...new Set([...picked, ...COMMON_CURRENCIES, ...rest])]
}
