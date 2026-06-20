const socket = io();
let allNews = [];
let marketSentiment = 50;
let currentSector = 'all';
let searchQuery = '';

// DOM Elements
const newsGrid = document.getElementById('news-grid');
const filterBtns = document.querySelectorAll('.filter-btn');
const searchInputs = document.querySelectorAll('.news-search-input');
const meterFill = document.getElementById('meter-fill');
const sentimentValue = document.getElementById('sentiment-value');
const themeToggle = document.getElementById('theme-toggle');

// Initialize Theme
const savedTheme = localStorage.getItem('theme') || 'dark-theme';
document.body.className = savedTheme;
if (themeToggle) updateThemeIcon(savedTheme);

// Socket Events
socket.on('news_update', (news) => {
    allNews = news;
    renderNews();
});

socket.on('sentiment_update', (sentiment) => {
    marketSentiment = sentiment;
    updateSentimentMeter();
});

function updateSentimentMeter() {
    if (!meterFill) return;
    meterFill.style.width = `${marketSentiment}%`;
    let mood = 'Neutral';
    if (marketSentiment > 65) mood = 'Bullish';
    else if (marketSentiment < 35) mood = 'Bearish';
    sentimentValue.innerHTML = `${marketSentiment}% ${mood}`;
    
    if (marketSentiment > 65) meterFill.style.boxShadow = '0 0 15px rgba(0, 230, 118, 0.5)';
    else if (marketSentiment < 35) meterFill.style.boxShadow = '0 0 15px rgba(255, 23, 68, 0.5)';
    else meterFill.style.boxShadow = '0 0 15px rgba(249, 212, 35, 0.3)';
}

function renderNews() {
    newsGrid.innerHTML = '';
    const filteredNews = allNews.filter(news => {
        const searchLower = searchQuery.toLowerCase();
        const matchesSearch = news.title.toLowerCase().includes(searchLower) || 
                            news.sector.toLowerCase().includes(searchLower) ||
                            (news.affectedStocks || []).some(s => s.toLowerCase().includes(searchLower)) ||
                            (news.explanation || '').toLowerCase().includes(searchLower);
        
        let matchesSector = false;
        if (currentSector === 'all') matchesSector = true;
        else if (currentSector === 'high-impact') matchesSector = news.isHighImpact === true && news.isAI === true;
        else matchesSector = news.sector === currentSector;

        return matchesSearch && matchesSector;
    });

    if (filteredNews.length === 0) {
        newsGrid.innerHTML = `<div class="loader-container"><i class="fas fa-search" style="font-size:3rem; margin-bottom:1rem; opacity:0.3;"></i><p>No matching news found.</p></div>`;
        return;
    }

    filteredNews.forEach((news, index) => {
        const card = document.createElement('div');
        card.className = `news-card glass ${news.isHighImpact ? 'high-impact-card' : ''}`;
        card.style.animationDelay = `${index * 0.1}s`;

        // Compact Stock Pills
        const stocksHtml = (news.affectedStocks || []).map(stock => `
            <span class="stock-pill">${stock}</span>
        `).join('');

        // Format Date: Monday, 08:30 PM
        const dateObj = new Date(news.pubDate);
        const formattedTime = dateObj.toLocaleTimeString('en-US', { 
            hour: '2-digit', 
            minute: '2-digit', 
            hour12: true 
        });
        const formattedDay = dateObj.toLocaleDateString('en-US', { 
            weekday: 'short' 
        });

        card.innerHTML = `
            <div class="scan-line"></div>
            <div class="card-header">
                <div>
                    ${news.isHighImpact ? '<span class="high-impact-badge"><i class="fas fa-bolt"></i> HIGH IMPACT</span>' : ''}
                    ${news.isAI ? '<span class="ai-badge"><i class="fas fa-robot"></i> AI INSIGHT</span>' : ''}
                    <span class="sector-tag">${news.sector}</span>
                </div>
                <span class="impact-badge impact-${news.impact.toLowerCase()}">
                    <i class="fas ${news.impact === 'Positive' ? 'fa-arrow-up' : (news.impact === 'Negative' ? 'fa-arrow-down' : 'fa-minus')}"></i>
                    ${news.impact}
                </span>
            </div>
            
            <h3>${news.title}</h3>
            
            <div class="ai-detail-box">
                <span class="ai-label">Analysis Logic</span>
                <p class="ai-explanation">${news.explanation || news.description}</p>
            </div>
            
            <!-- In Simple Words section for retail readers -->
            <div class="simple-summary-box">
                <span class="ai-label" style="color: var(--positive);"><i class="fas fa-book-open"></i> In Simple Words</span>
                <p class="ai-explanation">${news.simpleSummary || news.summary || news.title}</p>
            </div>


            <div class="stock-impact-box">
                <span class="ai-label" style="width: 100%; margin-bottom: 0.8rem;">Targeted stocks</span>
                <div class="stock-pills-container">
                    ${stocksHtml}
                </div>
            </div>

            <div class="card-footer" style="display: flex; justify-content: space-between; align-items: center; margin-top: 1.5rem; border-top: 1px solid var(--glass-border); padding-top: 1rem;">
                <span class="timestamp" style="font-size: 0.8rem; color: var(--text-dim);">
                    <i class="far fa-calendar-alt"></i> ${formattedDay}, ${formattedTime}
                </span>
                <a href="${news.link}" target="_blank" class="source-button">
                    View Source <i class="fas fa-chevron-right"></i>
                </a>
            </div>
        `;
        newsGrid.appendChild(card);
    });
}

// Event Listeners
filterBtns.forEach(btn => {
    btn.addEventListener('click', () => {
        filterBtns.forEach(b => b.classList.remove('active'));
        btn.classList.add('active');
        currentSector = btn.getAttribute('data-sector');
        renderNews();
    });
});

searchInputs.forEach(input => {
    input.addEventListener('input', (e) => {
        searchQuery = e.target.value;
        searchInputs.forEach(si => { if (si !== e.target) si.value = searchQuery; });
        renderNews();
    });
});

// Theme Toggle
if (themeToggle) {
    themeToggle.addEventListener('click', () => {
        const isDark = document.body.classList.contains('dark-theme');
        const newTheme = isDark ? 'light-theme' : 'dark-theme';
        document.body.className = newTheme;
        localStorage.setItem('theme', newTheme);
        updateThemeIcon(newTheme);
    });
}

function updateThemeIcon(theme) {
    if (!themeToggle) return;
    const icon = themeToggle.querySelector('i');
    if (icon) icon.className = theme === 'dark-theme' ? 'fas fa-sun' : 'fas fa-moon';
}
