const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const axios = require('axios');
const cheerio = require('cheerio');
const cors = require('cors');
const dotenv = require('dotenv');
const Parser = require('rss-parser');
const { GoogleGenerativeAI } = require("@google/generative-ai");

dotenv.config();

const app = express();
const server = http.createServer(app);
const io = new Server(server, {
    cors: { origin: "*", methods: ["GET", "POST"] }
});

const port = process.env.PORT || 3000;
const parser = new Parser();
const genAI = process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY !== 'PASTE_YOUR_GEMINI_API_KEY_HERE' 
    ? new GoogleGenerativeAI(process.env.GEMINI_API_KEY) 
    : null;

app.use(cors());
app.use(express.json());
app.use(express.static('./'));

// Expanded Fallback Rule System - Contains a large, realistic set of actively-traded NSE/BSE and Global listed companies
const RULES = {
    sectors: {
        Banking: ['bank', 'hdfc', 'sbi', 'icici', 'axis', 'rbi', 'interest rate', 'repo rate', 'loan', 'mortgage', 'finance', 'jpmorgan', 'goldman', 'wells fargo', 'citigroup', 'fed', 'federal reserve', 'treasury', 'central bank', 'inflation', 'yield'],
        Energy: ['reliance', 'ongc', 'oil', 'gas', 'petrol', 'diesel', 'renewable', 'solar', 'wind', 'power', 'coal', 'energy', 'exxon', 'chevron', 'crude', 'brent', 'opec', 'aramco', 'bp'],
        IT: ['tcs', 'infosys', 'wipro', 'tech', 'software', 'digital', 'ai', 'cloud', 'cyber', 'it services', 'tata consultancy', 'apple', 'microsoft', 'google', 'nvidia', 'meta', 'alphabet', 'amazon', 'semiconductor', 'chip', 'nasdaq', 'software', 'hardware'],
        Pharma: ['pharma', 'dr reddy', 'sun pharma', 'vaccine', 'medicine', 'health', 'drug', 'fda', 'clinical', 'hospital', 'pfizer', 'moderna', 'astrazeneca', 'novartis', 'roche', 'eli lilly', 'johnson & johnson', 'biotech'],
        Auto: ['tata motors', 'maruti', 'mahindra', 'ev', 'vehicle', 'automobile', 'car', 'truck', 'tesla', 'toyota', 'volkswagen', 'byd', 'ford', 'general motors', 'hyundai'],
        FMCG: ['itc', 'unilever', 'hul', 'nestle', 'consumption', 'retail', 'fmcg', 'goods', 'walmart', 'coca-cola', 'coke', 'pepsico', 'pepsi', 'costco', 'mcdonalds', 'starbucks', 'nike']
    },
    stocks: {
        Banking: [
            'HDFC Bank', 'SBI', 'ICICI Bank', 'Axis Bank', 'Kotak Mahindra', 'IndusInd Bank', 'Bank of Baroda', 
            'PNB', 'Canara Bank', 'IDFC First Bank', 'Federal Bank', 'Union Bank', 'IDBI Bank', 'Indian Bank', 
            'Bandhan Bank', 'RBL Bank', 'Yes Bank', 'Karur Vysya Bank', 'City Union Bank', 'BANKBEES ETF',
            'JPMorgan Chase', 'Bank of America', 'Goldman Sachs', 'Morgan Stanley', 'Wells Fargo', 'Citigroup', 'Berkshire Hathaway', 'HSBC'
        ],
        Energy: [
            'Reliance Industries', 'ONGC', 'Tata Power', 'Adani Green', 'NTPC', 'Coal India', 'BPCL', 'IOC', 
            'Power Grid', 'GAIL', 'Adani Power', 'JSW Energy', 'NHPC', 'Indian Energy Exchange', 'Oil India', 
            'Castrol India', 'Adani Total Gas', 'Mahanagar Gas', 'Indraprastha Gas', 'NIFTYBEES ETF',
            'ExxonMobil', 'Chevron', 'Shell', 'BP', 'Saudi Aramco'
        ],
        IT: [
            'TCS', 'Infosys', 'Wipro', 'HCL Tech', 'LTIMindtree', 'Tech Mahindra', 'Tata Elxsi', 'Persistent Systems', 
            'Coforge', 'Mphasis', 'Oracle Financial Services', 'KPIT Technologies', 'Tata Technologies', 'Cyient', 
            'Birlasoft', 'Sonata Software', 'Zensar Technologies', 'Happiest Minds', 'Intellect Design', 'ITBEES ETF',
            'Apple', 'Microsoft', 'Alphabet (Google)', 'Amazon', 'Nvidia', 'Meta', 'Netflix', 'Salesforce', 'Adobe', 'AMD', 'Intel', 'TSMC'
        ],
        Pharma: [
            'Sun Pharma', 'Dr Reddy\'s', 'Cipla', 'Divi\'s Lab', 'Apollo Hospitals', 'Lupin', 'Zydus Life', 
            'Aurobindo Pharma', 'Biocon', 'Torrent Pharma', 'Max Healthcare', 'IPCA Labs', 'Laurus Labs', 
            'Glenmark', 'Alkem Laboratories', 'Syngene', 'Gland Pharma', 'Abbott India', 'Pfizer India', 'PHARMABEES ETF',
            'Pfizer', 'Johnson & Johnson', 'Eli Lilly', 'Merck', 'Novartis', 'Roche', 'AstraZeneca', 'Moderna'
        ],
        Auto: [
            'Tata Motors', 'Maruti Suzuki', 'Mahindra & Mahindra', 'Bajaj Auto', 'Eicher Motors', 'TVS Motor', 
            'Hero MotoCorp', 'Ashok Leyland', 'Bharat Forge', 'MRF', 'Balkrishna Industries', 'Apollo Tyres', 
            'CEAT', 'Exide Industries', 'Amara Raja Energy', 'Motherson Sumi', 'Sona BLW', 'Bosch', 'AUTOBEES ETF',
            'Tesla', 'Toyota', 'Volkswagen', 'BYD', 'General Motors', 'Ford'
        ],
        FMCG: [
            'ITC', 'Hindustan Unilever', 'Nestle India', 'Britannia', 'Dabur', 'Marico', 'Godrej Consumer', 
            'Varun Beverages', 'Colgate-Palmolive', 'Tata Consumer', 'Emami', 'Gillette India', 'Procter & Gamble', 
            'Jyothy Labs', 'Zydus Wellness', 'Bikaji Foods', 'Balaji Mines', 'FMCGBEES ETF',
            'Walmart', 'Costco', 'Coca-Cola', 'PepsiCo', 'McDonald\'s', 'Nike'
        ],
        Other: [
            'NIFTYBEES', 'JUNIORBEES', 'GOLDBEES', 'Adani Enterprises', 'Larsen & Toubro', 'Jio Financial', 
            'Tata Steel', 'JSW Steel', 'Hindalco', 'Vedanta', 'DLF', 'Godrej Properties', 'Macrotech Developers', 
            'Titan Company', 'Trent', 'Kalyan Jewellers', 'InterGlobe Aviation', 'IRCTC', 'Zomato', 'Paytm', 
            'Nykaa', 'Policybazaar', 'Delhivery',
            'S&P 500 Index', 'Nasdaq Composite', 'Dow Jones Industrial Average'
        ]
    }
};

// Search aliases to map colloquial keywords/abbreviations in news articles to specific listed stocks
const STOCK_ALIASES = {
    'HDFC Bank': ['hdfc'],
    'SBI': ['sbi', 'state bank of india'],
    'ICICI Bank': ['icici'],
    'Axis Bank': ['axis bank'],
    'Kotak Mahindra': ['kotak mahindra', 'kotak bank'],
    'IndusInd Bank': ['indusind'],
    'Bank of Baroda': ['bob', 'bank of baroda'],
    'PNB': ['pnb', 'punjab national bank'],
    'Canara Bank': ['canara bank'],
    'IDFC First Bank': ['idfc first', 'idfc bank'],
    'Federal Bank': ['federal bank'],
    'Union Bank': ['union bank of india', 'union bank'],
    'IDBI Bank': ['idbi bank', 'idbi'],
    'Indian Bank': ['indian bank'],
    'Bandhan Bank': ['bandhan bank', 'bandhan'],
    'RBL Bank': ['rbl bank', 'rbl'],
    'Yes Bank': ['yes bank'],
    'Karur Vysya Bank': ['karur vysya'],
    'City Union Bank': ['city union bank', 'cub'],
    'BANKBEES ETF': ['bankbees'],
    'Reliance Industries': ['reliance', 'ril', 'jio'],
    'ONGC': ['ongc', 'oil and natural gas corporation'],
    'Tata Power': ['tata power'],
    'Adani Green': ['adani green'],
    'NTPC': ['ntpc'],
    'Coal India': ['coal india'],
    'BPCL': ['bpcl', 'bharat petroleum'],
    'IOC': ['ioc', 'indian oil'],
    'Power Grid': ['power grid', 'powergrid'],
    'GAIL': ['gail'],
    'Adani Power': ['adani power'],
    'JSW Energy': ['jsw energy'],
    'NHPC': ['nhpc'],
    'Indian Energy Exchange': ['iex', 'indian energy exchange'],
    'Oil India': ['oil india'],
    'Castrol India': ['castrol'],
    'Adani Total Gas': ['adani total gas'],
    'Mahanagar Gas': ['mahanagar gas', 'mgl'],
    'Indraprastha Gas': ['indraprastha gas', 'igl'],
    'NIFTYBEES ETF': ['niftybees'],
    'TCS': ['tcs', 'tata consultancy'],
    'Infosys': ['infosys', 'infy'],
    'Wipro': ['wipro'],
    'HCL Tech': ['hcl tech', 'hcl technologies'],
    'LTIMindtree': ['ltimindtree', 'mindtree'],
    'Tech Mahindra': ['tech mahindra', 'techm'],
    'Tata Elxsi': ['tata elxsi'],
    'Persistent Systems': ['persistent systems', 'persistent'],
    'Coforge': ['coforge'],
    'Mphasis': ['mphasis'],
    'Oracle Financial Services': ['ofss', 'oracle financial'],
    'KPIT Technologies': ['kpit'],
    'Tata Technologies': ['tata technologies', 'tata tech'],
    'Cyient': ['cyient'],
    'Birlasoft': ['birlasoft'],
    'Sonata Software': ['sonata software', 'sonata'],
    'Zensar Technologies': ['zensar'],
    'Happiest Minds': ['happiest minds'],
    'Intellect Design': ['intellect design', 'intellect'],
    'Sun Pharma': ['sun pharma', 'sun pharmaceutical'],
    'Dr Reddy\'s': ['dr reddy', 'dr reddys'],
    'Cipla': ['cipla'],
    'Divi\'s Lab': ['divi\'s', 'divis lab'],
    'Apollo Hospitals': ['apollo hospital', 'apollo hospitals'],
    'Lupin': ['lupin'],
    'Zydus Life': ['zydus life', 'zydus lifesciences', 'zydus'],
    'Aurobindo Pharma': ['aurobindo'],
    'Biocon': ['biocon'],
    'Torrent Pharma': ['torrent pharma'],
    'Max Healthcare': ['max healthcare'],
    'IPCA Labs': ['ipca'],
    'Laurus Labs': ['laurus'],
    'Glenmark': ['glenmark'],
    'Alkem Laboratories': ['alkem'],
    'Syngene': ['syngene'],
    'Gland Pharma': ['gland pharma'],
    'Abbott India': ['abbott'],
    'Pfizer India': ['pfizer'],
    'PHARMABEES ETF': ['pharmabees'],
    'Tata Motors': ['tata motors'],
    'Maruti Suzuki': ['maruti suzuki', 'maruti'],
    'Mahindra & Mahindra': ['mahindra', 'm&m'],
    'Bajaj Auto': ['bajaj auto', 'bajaj'],
    'Eicher Motors': ['eicher'],
    'TVS Motor': ['tvs motor', 'tvs'],
    'Hero MotoCorp': ['hero motocorp', 'hero honda'],
    'Ashok Leyland': ['ashok leyland'],
    'Bharat Forge': ['bharat forge'],
    'MRF': ['mrf'],
    'Balkrishna Industries': ['balkrishna', 'bkt'],
    'Apollo Tyres': ['apollo tyres'],
    'CEAT': ['ceat'],
    'Exide Industries': ['exide'],
    'Amara Raja Energy': ['amara raja'],
    'Motherson Sumi': ['motherson sumi', 'motherson'],
    'Sona BLW': ['sona blw', 'sona comstar'],
    'Bosch': ['bosch'],
    'AUTOBEES ETF': ['autobees'],
    'ITC': ['itc'],
    'Hindustan Unilever': ['hul', 'hindustan unilever', 'unilever'],
    'Nestle India': ['nestle'],
    'Britannia': ['britannia'],
    'Dabur': ['dabur'],
    'Marico': ['marico'],
    'Godrej Consumer': ['godrej consumer', 'godrej cp'],
    'Varun Beverages': ['varun beverages', 'vbl'],
    'Colgate-Palmolive': ['colgate'],
    'Tata Consumer': ['tata consumer'],
    'Emami': ['emami'],
    'Gillette India': ['gillette'],
    'Procter & Gamble': ['p&g', 'procter & gamble'],
    'Jyothy Labs': ['jyothy'],
    'Zydus Wellness': ['zydus wellness'],
    'Bikaji Foods': ['bikaji'],
    'Balaji Amines': ['balaji amines'],
    'FMCGBEES ETF': ['fmcgbees'],
    'Larsen & Toubro': ['larsen & toubro', 'l&t', 'lt'],
    'Adani Enterprises': ['adani enterprises'],
    'Jio Financial': ['jio financial', 'jiofin', 'jio'],
    'Tata Steel': ['tata steel'],
    'JSW Steel': ['jsw steel'],
    'Hindalco': ['hindalco'],
    'Vedanta': ['vedanta'],
    'DLF': ['dlf'],
    'Godrej Properties': ['godrej properties'],
    'Macrotech Developers': ['macrotech', 'lodha'],
    'Titan Company': ['titan'],
    'Trent': ['trent'],
    'Kalyan Jewellers': ['kalyan jewellers'],
    'InterGlobe Aviation': ['indigo', 'interglobe'],
    'IRCTC': ['irctc'],
    'Zomato': ['zomato'],
    'Paytm': ['paytm'],
    'Nykaa': ['nykaa'],
    'Policybazaar': ['policybazaar', 'pb fintech'],
    'Delhivery': ['delhivery'],

    // Global Banking & Finance
    'JPMorgan Chase': ['jpmorgan', 'jp morgan', 'jpm'],
    'Bank of America': ['bank of america', 'bofa', 'bac'],
    'Goldman Sachs': ['goldman sachs', 'goldman', 'gs'],
    'Morgan Stanley': ['morgan stanley', 'ms'],
    'Wells Fargo': ['wells fargo', 'wfc'],
    'Citigroup': ['citigroup', 'citi', 'c'],
    'Berkshire Hathaway': ['berkshire hathaway', 'berkshire', 'brk'],
    'HSBC': ['hsbc'],
    
    // Global Energy
    'ExxonMobil': ['exxonmobil', 'exxon mobil', 'exxon', 'xom'],
    'Chevron': ['chevron', 'cvx'],
    'Shell': ['shell', 'rds'],
    'BP': ['bp'],
    'Saudi Aramco': ['aramco', 'saudi aramco'],
    
    // Global IT & Tech
    'Apple': ['apple', 'aapl', 'iphone maker'],
    'Microsoft': ['microsoft', 'msft', 'windows maker'],
    'Alphabet (Google)': ['alphabet', 'google', 'googl', 'goog'],
    'Amazon': ['amazon', 'amzn'],
    'Nvidia': ['nvidia', 'nvda', 'chipmaker'],
    'Meta': ['meta', 'facebook', 'instagram'],
    'Netflix': ['netflix', 'nflx'],
    'Salesforce': ['salesforce', 'crm'],
    'Adobe': ['adobe', 'adbe'],
    'AMD': ['amd', 'advanced micro devices'],
    'Intel': ['intel', 'intc'],
    'TSMC': ['tsmc', 'taiwan semiconductor'],
    
    // Global Pharma
    'Pfizer': ['pfizer', 'pfe'],
    'Johnson & Johnson': ['johnson & johnson', 'jnj'],
    'Eli Lilly': ['eli lilly', 'lly'],
    'Merck': ['merck', 'mrk'],
    'Novartis': ['novartis', 'nvs'],
    'Roche': ['roche'],
    'AstraZeneca': ['astrazeneca', 'azn'],
    'Moderna': ['moderna', 'mrna'],
    
    // Global Auto
    'Tesla': ['tesla', 'tsla', 'elon musk\'s car company'],
    'Toyota': ['toyota', 'tm'],
    'Volkswagen': ['volkswagen', 'vw'],
    'BYD': ['byd'],
    'General Motors': ['general motors', 'gm'],
    'Ford': ['ford motor', 'ford', 'f'],
    
    // Global FMCG & Retail
    'Walmart': ['walmart', 'wmt'],
    'Costco': ['costco', 'cost'],
    'Coca-Cola': ['coca-cola', 'coca cola', 'coke', 'ko'],
    'PepsiCo': ['pepsico', 'pepsi', 'pep'],
    'McDonald\'s': ['mcdonald\'s', 'mcdonalds', 'mcd'],
    'Nike': ['nike', 'nke'],
    
    // Global Indices
    'S&P 500 Index': ['s&p 500', 'spx', 's&p500', 'standard & poor'],
    'Nasdaq Composite': ['nasdaq', 'ndx', 'nasdaq 100'],
    'Dow Jones Industrial Average': ['dow jones', 'dji', 'dow']
};

/**
 * 1. URL Normalization Helper
 * Removes tracking parameters (utm_*, source, feed, ref) and normalizes paths/protocols.
 */
function normalizeUrl(urlStr) {
    try {
        const parsed = new URL(urlStr);
        const searchParams = parsed.searchParams;
        const keysToDelete = [];
        for (const key of searchParams.keys()) {
            if (key.startsWith('utm_') || ['source', 'feed', 'utm', 'ref'].includes(key)) {
                keysToDelete.push(key);
            }
        }
        keysToDelete.forEach(k => searchParams.delete(k));
        
        let pathname = parsed.pathname;
        if (pathname.endsWith('/') && pathname.length > 1) {
            pathname = pathname.slice(0, -1);
        }
        parsed.pathname = pathname;
        return parsed.toString().toLowerCase();
    } catch (e) {
        return urlStr.toLowerCase();
    }
}

/**
 * 2. Title Similarity Helper to detect duplicate news from different websites
 * Uses word overlap ratio and string inclusion checks to verify if two titles describe the same news.
 */
function isSimilarNews(title1, title2) {
    if (!title1 || !title2) return false;
    
    const cleanStr = (str) => str.toLowerCase().replace(/[^\w\s]/g, '').replace(/\s+/g, ' ').trim();
    const c1 = cleanStr(title1);
    const c2 = cleanStr(title2);
    
    if (c1 === c2) return true;
    
    // Substring inclusion check (if one title is completely included in the other and is long enough)
    if (c1.length > 15 && c2.length > 15) {
        if (c1.includes(c2) || c2.includes(c1)) return true;
    }
    
    // Stop words to ignore during similarity calculations
    const stopWords = new Set([
        'in', 'the', 'on', 'a', 'and', 'to', 'for', 'at', 'of', 'with', 'by', 'as', 'an', 
        'is', 'are', 'was', 'were', 'be', 'been', 'has', 'have', 'had', 'from', 'about', 
        'into', 'over', 'under', 'but', 'if', 'or', 'after', 'before', 'says', 'said', 'will'
    ]);
    
    const getWords = (s) => s.split(' ').filter(w => w.length > 2 && !stopWords.has(w));
    const w1 = getWords(c1);
    const w2 = getWords(c2);
    
    if (w1.length === 0 || w2.length === 0) return false;
    
    const set2 = new Set(w2);
    const intersection = w1.filter(w => set2.has(w));
    
    const overlapRatio1 = intersection.length / w1.length;
    const overlapRatio2 = intersection.length / w2.length;
    
    // If either title has 60% or more overlap in meaningful words, they are likely duplicates
    return overlapRatio1 >= 0.60 || overlapRatio2 >= 0.60;
}

/**
 * 2. Concurrency-Limiting Batch Helper
 */
async function runWithConcurrencyLimit(tasks, limit) {
    const results = [];
    const executing = new Set();
    
    for (const task of tasks) {
        const p = Promise.resolve().then(() => task());
        results.push(p);
        executing.add(p);
        
        const clean = () => executing.delete(p);
        p.then(clean, clean);
        
        if (executing.size >= limit) {
            await Promise.race(executing);
        }
    }
    
    return Promise.allSettled(results);
}

/**
 * 3. Conditional Scraping Evaluation
 */
function shouldScrape(article) {
    if (article.description && article.description.trim().length > 400) {
        return false;
    }
    const source = (article.source || '').toLowerCase();
    if (source.includes('yahoo') || source.includes('cnbc') || source.includes('marketwatch') || source.includes('economy')) {
        return false;
    }
    return true;
}

/**
 * 4. RSS Feed Fetching with Custom Headers
 */
async function fetchFeedContent(url) {
    const timestamp = new Date().toISOString();
    try {
        const response = await axios.get(url, {
            headers: {
                'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
                'Accept': 'application/xml,text/xml,application/xhtml+xml,text/html;q=0.9,image/webp,*/*;q=0.8',
                'Accept-Language': 'en-US,en;q=0.9',
                'Referer': new URL(url).origin,
                'Cache-Control': 'no-cache',
                'Pragma': 'no-cache'
            },
            timeout: 8000
        });
        return await parser.parseString(response.data);
    } catch (error) {
        console.error(`[${timestamp}] [Feed Error] Failed to fetch feed from ${url}: ${error.message}`);
        throw error;
    }
}

/**
 * 5. Article Content Web Scraper
 */
async function scrapeFullArticle(url) {
    const timestamp = new Date().toISOString();
    try {
        const { data } = await axios.get(url, { 
            headers: { 
                'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
                'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8'
            }, 
            timeout: 5000 
        });
        const $ = cheerio.load(data);
        $('script, style, nav, footer, header, iframe, noscript').remove();
        return $('p').text().substring(0, 3000).trim();
    } catch (e) { 
        console.warn(`[${timestamp}] [Scrape Warning] Failed to scrape article at ${url}: ${e.message}`);
        return ""; 
    }
}

/**
 * 6. AI Analyzer with simpleSummary and Specific Stock Extraction
 * Added simpleSummary and strict stock-matching filters in the prompt and JSON validator.
 */
async function analyzeWithAI(title, description, fullText) {
    if (!genAI) return null;
    
    const timestamp = new Date().toISOString();
    const modelNames = ["gemini-2.5-flash", "gemini-1.5-flash", "gemini-2.5-pro"];
    
    const prompt = `
    Analyze this Indian Stock Market / Global Macro news (including Indian stocks and major Global stocks like Apple, Nvidia, Tesla, Microsoft, Alphabet, JPMorgan, etc.):
    Title: ${title}
    Context: ${description || "N/A"}
    Full Article Snippet: ${fullText || "N/A"}

    Respond ONLY in JSON format with these exact keys:
    - sector: (Banking, Energy, IT, Pharma, Auto, FMCG, or Other)
    - impact: (Positive, Negative, or Neutral)
    - sentimentScore: (Integer from 0 to 100, where 50 is neutral, 100 is very positive, 0 is very critical/negative)
    - isHighImpact: (Boolean, true if this is extremely important news like Fed rates, war, huge earnings, or major policy change)
    - summary: (A 2-line simple summary)
    - simpleSummary: (A 2-3 line plain-language explanation of the news in easy-to-understand words without any financial jargon, written specifically for a non-expert retail reader, separate from the technical explanation)
    - explanation: (Detailed technical explanation of why this matters and the market implications)
    - affectedStocks: (List of specific listed companies directly mentioned in or affected by this article. Extract ONLY actual relevant stocks. Do NOT return the general sector stock list, and do NOT pad the list with unrelated stocks just to fill count. Return an empty array [] if no specific stocks are mentioned or impacted)
    - stockReasoning: (Brief logic connecting the news to the affected stocks, or explaining why no stocks were matched)
    `;

    for (const modelName of modelNames) {
        try {
            console.log(`[${timestamp}] [AI Info] Attempting analysis with model: ${modelName} for "${title.substring(0, 45)}..."`);
            const model = genAI.getGenerativeModel({ model: modelName });
            const result = await model.generateContent(prompt);
            const response = await result.response;
            const textResponse = response.text();
            
            const cleaned = textResponse.replace(/```json|```/g, "").trim();
            const resultData = JSON.parse(cleaned);
            
            if (resultData && typeof resultData === 'object' && 'sector' in resultData && 'impact' in resultData && 'simpleSummary' in resultData && 'affectedStocks' in resultData) {
                console.log(`[${timestamp}] [AI Success] Analysis succeeded using model: ${modelName}`);
                return resultData;
            } else {
                throw new Error("Result JSON is missing required output schema properties (including simpleSummary/affectedStocks)");
            }
        } catch (e) {
            console.error(`[${timestamp}] [AI Error] Model ${modelName} failed: ${e.message}`);
        }
    }
    
    console.error(`[${timestamp}] [AI Error] All Gemini models failed to analyze article: "${title}"`);
    return null;
}

/**
 * Helper to generate a human-like plain language summary of a news event
 * based on its sector classification and computed sentiment impact, for retail fallback.
 */
function generateSimpleSummary(sector, impact, title) {
    const sectorText = sector === 'Other' ? 'general market' : `${sector} sector`;
    let impactText = '';
    let stocksText = '';
    
    if (sector === 'Banking') {
        stocksText = ' banking companies like HDFC Bank, SBI, and JPMorgan';
    } else if (sector === 'Energy') {
        stocksText = ' energy stocks such as Reliance Industries, ExxonMobil, and Tata Power';
    } else if (sector === 'IT') {
        stocksText = ' IT and Tech majors like TCS, Apple, Infosys, and Nvidia';
    } else if (sector === 'Pharma') {
        stocksText = ' healthcare and pharma firms like Sun Pharma, Pfizer, and Cipla';
    } else if (sector === 'Auto') {
        stocksText = ' automotive companies like Tata Motors, Tesla, and Mahindra';
    } else if (sector === 'FMCG') {
        stocksText = ' consumer goods and retail giants like ITC, Walmart, and HUL';
    } else {
        stocksText = ' actively traded Indian and global stocks in the market';
    }

    if (impact === 'Positive') {
        impactText = `positive development that could boost confidence and drive stock prices up for${stocksText}.`;
    } else if (impact === 'Negative') {
        impactText = `negative news that might lead to short-term selling pressure or declining prices for${stocksText}.`;
    } else {
        impactText = `neutral event with steady conditions, meaning we don't expect major immediate movements for${stocksText}.`;
    }
    
    return `Regarding "${title}": This appears to be a ${impactText}`;
}

/**
 * 7. Improved Negation-Aware Sentiment Rule Engine
 * Extracts specific matched stocks from STOCK_ALIASES and assigns a title-fallback for simpleSummary.
 * Searches in title, description, and full article text for company name matches.
 */
function analyzeWithRules(title, description, fullText) {
    const text = (title + ' ' + (description || '') + ' ' + (fullText || '')).toLowerCase();

    
    // Sector Detection (Regex-based exact matching)
    let detectedSector = 'Other';
    for (const [sector, keywords] of Object.entries(RULES.sectors)) {
        if (keywords.some(keyword => new RegExp(`\\b${keyword}\\b`, 'i').test(text))) {
            detectedSector = sector;
            break;
        }
    }

    const tokens = text.split(/[^a-zA-Z0-9']+/).filter(Boolean);
    
    const negations = ['no', 'not', 'never', 'fail', 'failed', 'failing', 'lack', 'lacks', 'lacked', 'without'];
    const downward = ['fell', 'decline', 'declined', 'declines', 'drop', 'dropped', 'drops', 'slump', 'slumped', 'slumps', 'plunge', 'plunged', 'plunges', 'shrink', 'shrank', 'shrunk', 'contract', 'contracted', 'down', 'below', 'underperform', 'underperformed'];
    const upward = ['rose', 'rise', 'rises', 'jump', 'jumped', 'jumps', 'surge', 'surged', 'surges', 'grow', 'grew', 'grows', 'gain', 'gained', 'gains', 'boost', 'boosted', 'climb', 'climbed', 'up', 'above', 'outperform', 'outperformed'];
    
    const positiveTerms = ['profit', 'profits', 'growth', 'gain', 'gains', 'recovery', 'bullish', 'strong', 'positive', 'upbeat', 'record', 'highest', 'beat', 'beats', 'beaten', 'win', 'wins', 'won'];
    const negativeTerms = ['loss', 'losses', 'deficit', 'bearish', 'weak', 'negative', 'crash', 'slump', 'recession', 'miss', 'missed', 'misses', 'debt', 'debts', 'hurt', 'hurts', 'hit', 'hits'];

    let netScore = 0;
    let matchedCount = 0;
    const processedIndices = new Set();

    for (let i = 0; i < tokens.length; i++) {
        if (processedIndices.has(i)) continue;

        const token = tokens[i];

        // Case A: Negation modifier
        if (negations.includes(token)) {
            let foundModify = false;
            for (let j = i + 1; j <= Math.min(tokens.length - 1, i + 2); j++) {
                if (positiveTerms.includes(tokens[j]) || upward.includes(tokens[j])) {
                    netScore -= 1.0;
                    processedIndices.add(i);
                    processedIndices.add(j);
                    matchedCount++;
                    foundModify = true;
                    break;
                } else if (negativeTerms.includes(tokens[j]) || downward.includes(tokens[j])) {
                    netScore += 0.5;
                    processedIndices.add(i);
                    processedIndices.add(j);
                    matchedCount++;
                    foundModify = true;
                    break;
                }
            }
            if (!foundModify) {
                netScore -= 0.5;
                processedIndices.add(i);
                matchedCount++;
            }
        }
        // Case B: Positive term modified by negations or downward indicators
        else if (positiveTerms.includes(token)) {
            let isNegative = false;
            for (let j = Math.max(0, i - 2); j < i; j++) {
                if (negations.includes(tokens[j]) || downward.includes(tokens[j])) {
                    isNegative = true;
                    processedIndices.add(j);
                    break;
                }
            }
            if (!isNegative) {
                for (let j = i + 1; j <= Math.min(tokens.length - 1, i + 2); j++) {
                    if (downward.includes(tokens[j])) {
                        isNegative = true;
                        processedIndices.add(j);
                        break;
                    }
                }
            }

            if (isNegative) {
                netScore -= 1.0;
            } else {
                netScore += 1.0;
            }
            processedIndices.add(i);
            matchedCount++;
        }
        // Case C: Negative term modified by negations
        else if (negativeTerms.includes(token)) {
            let isNegated = false;
            for (let j = Math.max(0, i - 2); j < i; j++) {
                if (negations.includes(tokens[j])) {
                    isNegated = true;
                    processedIndices.add(j);
                    break;
                }
            }
            if (isNegated) {
                netScore += 0.5;
            } else {
                netScore -= 1.0;
            }
            processedIndices.add(i);
            matchedCount++;
        }
        // Case D: Upward directions
        else if (upward.includes(token)) {
            let isNegated = false;
            for (let j = Math.max(0, i - 2); j < i; j++) {
                if (negations.includes(tokens[j])) {
                    isNegated = true;
                    processedIndices.add(j);
                    break;
                }
            }
            if (isNegated) {
                netScore -= 1.0;
            } else {
                netScore += 0.8;
            }
            processedIndices.add(i);
            matchedCount++;
        }
        // Case E: Downward directions
        else if (downward.includes(token)) {
            let isNegated = false;
            for (let j = Math.max(0, i - 2); j < i; j++) {
                if (negations.includes(tokens[j])) {
                    isNegated = true;
                    processedIndices.add(j);
                    break;
                }
            }
            if (isNegated) {
                netScore += 0.5;
            } else {
                netScore -= 0.8;
            }
            processedIndices.add(i);
            matchedCount++;
        }
    }

    let impact = 'Neutral';
    let sentimentScore = 50;
    
    if (netScore > 0.2) {
        impact = 'Positive';
        sentimentScore = Math.min(100, 50 + Math.round((netScore / Math.max(1, matchedCount)) * 30));
    } else if (netScore < -0.2) {
        impact = 'Negative';
        sentimentScore = Math.max(0, 50 + Math.round((netScore / Math.max(1, matchedCount)) * 30));
    }

    // Direct extraction of relevant stocks by scanning matching aliases
    const affectedStocks = [];
    for (const [stockName, aliases] of Object.entries(STOCK_ALIASES)) {
        if (aliases.some(alias => new RegExp(`\\b${alias}\\b`, 'i').test(text))) {
            affectedStocks.push(stockName);
        }
    }

    const ruleSimpleSummary = generateSimpleSummary(detectedSector, impact, title);

    return {
        sector: detectedSector,
        impact: impact,
        sentimentScore: sentimentScore,
        isHighImpact: false,
        summary: title,
        simpleSummary: ruleSimpleSummary, // Use the generated human-like summary
        explanation: description || "Analyzed via Rule-Engine.",
        affectedStocks: affectedStocks,
        stockReasoning: affectedStocks.length > 0 ? "Direct keyword match detected." : "No specific stocks matched in rule-based analysis."
    };
}

let newsCache = [];
let marketSentiment = 50;

/**
 * 8. Refactored Fetch and Analysis Cycle
 */
async function fetchNews() {
    const timestamp = new Date().toISOString();
    console.log(`[${timestamp}] [Scanner Info] Starting news scan and analysis cycle...`);
    
    try {
        const feeds = [
            { name: "Economic Times Markets", url: "https://economictimes.indiatimes.com/markets/rssfeeds/1977021501.cms" },
            { name: "Moneycontrol Latest", url: "https://www.moneycontrol.com/rss/latestnews.xml" },
            { name: "LiveMint Markets", url: "https://www.livemint.com/rss/markets" },
            { name: "Business Standard Top Stories", url: "https://www.business-standard.com/rss/home_page_top_stories.rss" },
            { name: "Hindu BusinessLine Markets", url: "https://www.thehindubusinessline.com/markets/feeder/default.rss" },
            { name: "Yahoo Finance Global Macro", url: "https://finance.yahoo.com/news/rssindex" }
        ];

        const fortyEightHoursAgo = new Date();
        fortyEightHoursAgo.setHours(fortyEightHoursAgo.getHours() - 48);

        const feedTasks = feeds.map(feedInfo => async () => {
            const feed = await fetchFeedContent(feedInfo.url);
            return { feed, feedInfo };
        });
        
        const feedResults = await runWithConcurrencyLimit(feedTasks, 5);
        let allArticles = [];

        for (const result of feedResults) {
            if (result.status === 'fulfilled' && result.value) {
                const { feed, feedInfo } = result.value;
                for (const item of feed.items.slice(0, 30)) {
                    const pubDate = item.pubDate ? new Date(item.pubDate) : new Date();
                    if (pubDate >= fortyEightHoursAgo) {
                        allArticles.push({ 
                            link: item.link, 
                            title: item.title, 
                            description: item.contentSnippet || item.content || "", 
                            pubDate: pubDate.toISOString(), 
                            source: feedInfo.name 
                        });
                    }
                }
            }
        }

        const uniqueArticles = [];
        const seenLinks = new Set();
        
        for (const a of allArticles) {
            const norm = normalizeUrl(a.link);
            
            // 1. Skip if link is already processed in this batch
            if (seenLinks.has(norm)) continue;
            
            // 2. Skip if a similar title has already been added in this batch
            const isDupInBatch = uniqueArticles.some(existing => isSimilarNews(existing.title, a.title));
            if (isDupInBatch) {
                console.log(`[${timestamp}] [Scanner Info] Skipping duplicate article in current scan batch: "${a.title.substring(0, 40)}..."`);
                continue;
            }
            
            // 3. Skip if a similar title already exists in the active newsCache (previously processed)
            const isDupInCache = newsCache.some(cached => isSimilarNews(cached.title, a.title));
            if (isDupInCache) {
                continue;
            }
            
            seenLinks.add(norm);
            uniqueArticles.push(a);
        }

        const unanalyzedArticles = uniqueArticles.filter(article => {
            const normLink = normalizeUrl(article.link);
            return !newsCache.some(c => normalizeUrl(c.link) === normLink);
        });

        const articlesToProcess = unanalyzedArticles.slice(0, 15);
        
        if (articlesToProcess.length > 0) {
            console.log(`[${timestamp}] [Scanner Info] Found ${articlesToProcess.length} new articles to analyze.`);
            
            const articleTasks = articlesToProcess.map(article => async () => {
                const innerTimestamp = new Date().toISOString();
                let fullText = "";
                
                if (shouldScrape(article)) {
                    console.log(`[${innerTimestamp}] [Fetch] Scraping webpage text: "${article.title.substring(0, 40)}..."`);
                    fullText = await scrapeFullArticle(article.link);
                } else {
                    console.log(`[${innerTimestamp}] [Fetch] Skipping scraping (sufficient summary): "${article.title.substring(0, 40)}..."`);
                    fullText = article.description || "";
                }
                
                let analysis = await analyzeWithAI(article.title, article.description, fullText);
                
                if (!analysis) {
                    analysis = analyzeWithRules(article.title, article.description, fullText);
                    analysis.isAI = false;
                } else {
                    analysis.isAI = true;
                }
                
                return { ...article, ...analysis };
            });

            const articleResults = await runWithConcurrencyLimit(articleTasks, 5);
            
            for (const res of articleResults) {
                if (res.status === 'fulfilled' && res.value) {
                    newsCache.push(res.value);
                }
            }
        } else {
            console.log(`[${timestamp}] [Scanner Info] No new articles found during this fetch cycle.`);
        }

        newsCache = newsCache.filter(n => new Date(n.pubDate) >= fortyEightHoursAgo);
        newsCache.sort((a, b) => new Date(b.pubDate) - new Date(a.pubDate));

        if (newsCache.length > 100) {
            newsCache = newsCache.slice(0, 100);
        }

        if (newsCache.length > 0) {
            const avgSentiment = Math.round(newsCache.reduce((acc, n) => acc + (n.sentimentScore || 50), 0) / newsCache.length);
            marketSentiment = avgSentiment;
        }

        io.emit('news_update', newsCache);
        io.emit('sentiment_update', marketSentiment);
        console.log(`[${new Date().toISOString()}] [Dashboard Info] Dashboard Updated: ${newsCache.length} live articles. Sentiment: ${marketSentiment}%`);
    } catch (error) { 
        console.error(`[${timestamp}] [Scanner Error] General fetchNews cycle error: ${error.message}`); 
    }
}

fetchNews();
setInterval(fetchNews, 45000);

io.on('connection', (socket) => {
    socket.emit('news_update', newsCache);
    socket.emit('sentiment_update', marketSentiment);
});

server.listen(port, () => {
    console.log(`Server running at http://localhost:${port}`);
});

