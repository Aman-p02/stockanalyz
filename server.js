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

// Fallback Rule System
const RULES = {
    sectors: {
        Banking: ['bank', 'hdfc', 'sbi', 'icici', 'axis', 'rbi', 'interest rate', 'repo rate', 'loan', 'mortgage', 'finance'],
        Energy: ['reliance', 'ongc', 'oil', 'gas', 'petrol', 'diesel', 'renewable', 'solar', 'wind', 'power', 'coal', 'energy'],
        IT: ['tcs', 'infosys', 'wipro', 'tech', 'software', 'digital', 'ai', 'cloud', 'cyber', 'it services', 'tata consultancy'],
        Pharma: ['pharma', 'dr reddy', 'sun pharma', 'vaccine', 'medicine', 'health', 'drug', 'fda', 'clinical', 'hospital'],
        Auto: ['tata motors', 'maruti', 'mahindra', 'ev', 'vehicle', 'automobile', 'car', 'truck'],
        FMCG: ['itc', 'unilever', 'hul', 'nestle', 'consumption', 'retail', 'fmcg', 'goods']
    },
    stocks: {
        Banking: ['HDFC Bank', 'SBI', 'ICICI Bank', 'Axis Bank', 'Kotak Mahindra', 'IndusInd Bank', 'Bank of Baroda', 'PNB', 'Canara Bank', 'IDFC First', 'BANKBEES ETF'],
        Energy: ['Reliance Industries', 'ONGC', 'Tata Power', 'Adani Green', 'NTPC', 'Coal India', 'BPCL', 'IOC', 'Power Grid', 'GAIL', 'NIFTYBEES ETF'],
        IT: ['TCS', 'Infosys', 'Wipro', 'HCL Tech', 'LTIMindtree', 'Tech Mahindra', 'Tata Elxsi', 'Persistent Systems', 'Coforge', 'Mphasis', 'ITBEES ETF'],
        Pharma: ['Sun Pharma', 'Dr Reddy\'s', 'Cipla', 'Divi\'s Lab', 'Apollo Hospitals', 'Lupin', 'Zydus Life', 'Aurobindo Pharma', 'Biocon', 'Torrent Pharma', 'PHARMABEES ETF'],
        Auto: ['Tata Motors', 'Maruti Suzuki', 'Mahindra & Mahindra', 'Bajaj Auto', 'Eicher Motors', 'TVS Motor', 'Hero MotoCorp', 'Ashok Leyland', 'Bharat Forge', 'AUTOBEES ETF'],
        FMCG: ['ITC', 'Hindustan Unilever', 'Nestle', 'Britannia', 'Dabur', 'Marico', 'Godrej CP', 'Varun Beverages', 'Colgate', 'Tata Consumer', 'FMCGBEES ETF'],
        Other: ['NIFTYBEES', 'JUNIORBEES', 'GOLDBEES', 'Adani Enterprises', 'Larsen & Toubro', 'Jio Financial']
    }
};

async function scrapeFullArticle(url) {
    try {
        const { data } = await axios.get(url, { headers: { 'User-Agent': 'Mozilla/5.0' }, timeout: 5000 });
        const $ = cheerio.load(data);
        $('script, style, nav, footer, header').remove();
        return $('p').text().substring(0, 3000);
    } catch (e) { return ""; }
}

async function analyzeWithAI(title, description, fullText) {
    if (!genAI) return null;
    try {
        const modelNames = ["gemini-1.5-flash", "gemini-1.5-flash-latest"];
        let resultData = null;
        for (const modelName of modelNames) {
            try {
                const model = genAI.getGenerativeModel({ model: modelName });
                const prompt = `
                Analyze this Indian Stock Market news:
                Title: ${title}
                Context: ${description}
                Full Article Snippet: ${fullText}

                Respond ONLY in JSON format with these exact keys:
                - sector: (Banking, Energy, IT, Pharma, Auto, FMCG, or Other)
                - impact: (Positive, Negative, or Neutral)
                - sentimentScore: (Integer from 0 to 100, where 50 is neutral, 100 is very positive, 0 is very critical/negative)
                - isHighImpact: (Boolean, true if this is extremely important news like Fed rates, war, huge earnings, or major policy change)
                - summary: (A 2-line simple summary)
                - explanation: (Detailed explanation of why this matters)
                - affectedStocks: (List of 3-4 stocks)
                - stockReasoning: (Brief logic)
                `;
                const result = await model.generateContent(prompt);
                const response = await result.response;
                const cleaned = response.text().replace(/```json|```/g, "").trim();
                resultData = JSON.parse(cleaned);
                break;
            } catch (e) { continue; }
        }
        return resultData;
    } catch (e) { return null; }
}

function analyzeWithRules(title, description) {
    const text = (title + ' ' + (description || '')).toLowerCase();
    let detectedSector = 'Other';
    let impactScore = 50; // default neutral
    let impVal = 0;
    const pos = ['rise', 'surge', 'growth', 'profit', 'up', 'gain', 'increase', 'bullish', 'strong', 'positive', 'jump'];
    const neg = ['fall', 'decline', 'loss', 'down', 'drop', 'decrease', 'bearish', 'weak', 'negative', 'crash', 'slump'];
    
    pos.forEach(w => { if (new RegExp(`\\b${w}\\b`, 'i').test(text)) impVal++; });
    neg.forEach(w => { if (new RegExp(`\\b${w}\\b`, 'i').test(text)) impVal--; });

    if (impVal > 0) impactScore = 75;
    else if (impVal < 0) impactScore = 25;

    for (const [sector, keywords] of Object.entries(RULES.sectors)) {
        if (keywords.some(keyword => new RegExp(`\\b${keyword}\\b`, 'i').test(text))) {
            detectedSector = sector;
            break;
        }
    }

    return {
        sector: detectedSector,
        impact: impVal > 0 ? 'Positive' : (impVal < 0 ? 'Negative' : 'Neutral'),
        sentimentScore: impactScore,
        isHighImpact: false, // Rule-based never marks high impact as per user instruction
        summary: title,
        explanation: description || "Analyzed via Rule-Engine.",
        affectedStocks: RULES.stocks[detectedSector] || [],
        stockReasoning: "Sector-based mapping applied."
    };
}

let newsCache = [];
let marketSentiment = 50;

async function fetchNews() {
    try {
        const feeds = [
            'https://economictimes.indiatimes.com/markets/rssfeeds/1977021501.cms',
            'https://www.moneycontrol.com/rss/latestnews.xml',
            'https://www.forexfactory.com/news.xml'
        ];

        let allArticles = [];
        const fortyEightHoursAgo = new Date();
        fortyEightHoursAgo.setHours(fortyEightHoursAgo.getHours() - 48);

        for (const url of feeds) {
            try {
                const feed = await parser.parseURL(url);
                for (const item of feed.items.slice(0, 30)) {
                    if (new Date(item.pubDate) >= fortyEightHoursAgo) {
                        allArticles.push({ link: item.link, title: item.title, description: item.contentSnippet, pubDate: item.pubDate, source: feed.title || 'Finance News' });
                    }
                }
            } catch (err) { }
        }

        const uniqueArticles = [];
        const seenLinks = new Set();
        allArticles.forEach(a => { if (!seenLinks.has(a.link)) { seenLinks.add(a.link); uniqueArticles.push(a); } });

        // Accumulate and deduplicate with existing cache
        for (const article of uniqueArticles.slice(0, 15)) {
            // Check if this link is already analyzed in our cache
            const alreadyCached = newsCache.find(c => c.link === article.link);
            if (alreadyCached) continue;

            console.log(`AI Analyzing New: ${article.title.substring(0, 40)}...`);
            const fullText = await scrapeFullArticle(article.link);
            let analysis = await analyzeWithAI(article.title, article.description, fullText);
            
            if (!analysis) {
                analysis = analyzeWithRules(article.title, article.description);
                analysis.isAI = false;
            } else { analysis.isAI = true; }

            newsCache.push({ ...article, ...analysis });
        }

        // Final Filter: Keep only items from last 48 hours
        newsCache = newsCache.filter(n => new Date(n.pubDate) >= fortyEightHoursAgo);
        
        // Sort by date (latest first)
        newsCache.sort((a, b) => new Date(b.pubDate) - new Date(a.pubDate));

        // Limit cache size to 100 items for performance
        if (newsCache.length > 100) newsCache = newsCache.slice(0, 100);

        // Calculate Global Sentiment from the full cache
        if (newsCache.length > 0) {
            const avgSentiment = Math.round(newsCache.reduce((acc, n) => acc + (n.sentimentScore || 50), 0) / newsCache.length);
            marketSentiment = avgSentiment;
        }

        io.emit('news_update', newsCache);
        io.emit('sentiment_update', marketSentiment);
        console.log(`Dashboard Updated: ${newsCache.length} live articles. Sentiment: ${marketSentiment}%`);
    } catch (error) { console.error('Fetch Error:', error.message); }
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
