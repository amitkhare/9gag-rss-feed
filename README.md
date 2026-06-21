# 9GAG RSS Feed Generator

A Cloudflare Worker that generates RSS feeds from 9GAG posts. Since 9GAG doesn't provide an official RSS feed, this worker fetches posts from their API and converts them to RSS format.

## Features

- ✨ Generates RSS 2.0 compliant feeds
- 🔥 Supports Hot, Trending, and Fresh posts
- 📂 Works with different sections (funny, gaming, etc.)
- 🌟 **Combined feeds** from multiple categories
- 🖼️ Includes post images and metadata
- ⚡ Fast and serverless with Cloudflare Workers
- 💾 **Smart two-layer caching** (API responses + RSS feeds)
- 🚀 Parallel fetching for combined feeds
- 🌐 CORS enabled for cross-origin requests
- ⚙️ Configurable cache duration in code
- 🔍 Automatic duplicate removal in combined feeds
- 📊 Cache status headers for debugging

## Available Endpoints

### Single Category Feeds
- `/feed/hot` - Hot posts
- `/feed/trending` - Trending posts
- `/feed/fresh` - Fresh posts
- `/feed/hot/funny` - Hot posts from Funny section
- `/feed/hot/gaming` - Hot posts from Gaming section
- `/feed/hot/nsfw` - Hot NSFW posts

### Combined Feed (Multiple Categories)
- `/feed/combined?categories=funny,gaming` - Combined posts from multiple categories
- `/feed/combined?categories=funny,gaming,wtf&limit=30` - Get 30 posts from 3 categories
- `/feed/combined?categories=funny,gaming&type=trending` - Trending posts from multiple categories

## Query Parameters

Customize your feed by adding query parameters:

### Single Category Feeds

- **`limit`** - Number of posts to fetch
  - Default: `10`
  - Minimum: `1`
  - Maximum: `50`
  - Example: `?limit=25`

- **`nocache`** - Bypass cache and get fresh data
  - Default: `0` (cache enabled)
  - Set to `1` to bypass: `?nocache=1`

### Combined Feeds

- **`categories`** - Comma-separated category names (required)
  - Example: `?categories=funny,gaming,wtf`

- **`type`** - Feed type (default: `hot`)
  - Options: `hot`, `trending`, `fresh`
  - Example: `?type=trending`

- **`limit`** - Total posts in combined feed (default: `10`, max: `50`)
  - Example: `?limit=30`

- **`perCategory`** - Posts per category before merging (default: same as `limit`)
  - Example: `?perCategory=5`

- **`nocache`** - Bypass cache
  - Example: `?nocache=1`

### Popular Categories

`funny`, `gaming`, `wtf`, `awesome`, `nsfw`, `comic`, `anime-manga`, `movie-tv`, `meme`, `girl`, `wholesome`, `gif`, `cosplay`, `food`, `cute`, `animalsbeingbros`, `satisfying`

### Usage Examples

**Single Category:**
```
# Get 5 hot posts
https://9gag-rss-feed.your-subdomain.workers.dev/feed/hot?limit=5

# Get 30 trending posts
https://9gag-rss-feed.your-subdomain.workers.dev/feed/trending?limit=30

# Get 15 fresh funny posts
https://9gag-rss-feed.your-subdomain.workers.dev/feed/fresh/funny?limit=15

# Get maximum 50 gaming posts
https://9gag-rss-feed.your-subdomain.workers.dev/feed/hot/gaming?limit=50

# Bypass cache for testing
https://9gag-rss-feed.your-subdomain.workers.dev/feed/hot?nocache=1
```

**Combined Categories:**
```
# Get posts from funny and gaming
https://9gag-rss-feed.your-subdomain.workers.dev/feed/combined?categories=funny,gaming

# Get 30 posts total from 3 categories
https://9gag-rss-feed.your-subdomain.workers.dev/feed/combined?categories=funny,wtf,gaming&limit=30

# Get trending posts from multiple categories
https://9gag-rss-feed.your-subdomain.workers.dev/feed/combined?categories=funny,gaming&type=trending&limit=20

# Get 5 posts from each category, merge and limit to 15 total
https://9gag-rss-feed.your-subdomain.workers.dev/feed/combined?categories=funny,gaming,wtf&perCategory=5&limit=15
```

## Setup

### Prerequisites

- [Node.js](https://nodejs.org/) installed
- [Cloudflare account](https://dash.cloudflare.com/sign-up) (free tier works!)
- [Wrangler CLI](https://developers.cloudflare.com/workers/wrangler/) installed

### Installation

1. Install dependencies:
```bash
npm install
```

2. Login to Cloudflare (if you haven't already):
```bash
npx wrangler login
```

3. Test locally:
```bash
npm run dev
```

4. Deploy to Cloudflare Workers:
```bash
npm run deploy
```

## Usage

After deployment, you'll get a URL like:
```
https://9gag-rss-feed.your-subdomain.workers.dev
```

Add any of these feeds to your RSS reader:
- `https://9gag-rss-feed.your-subdomain.workers.dev/feed/hot`
- `https://9gag-rss-feed.your-subdomain.workers.dev/feed/trending`
- `https://9gag-rss-feed.your-subdomain.workers.dev/feed/fresh`

## How It Works

### Single Category Feed
1. The worker receives a request for a feed
2. Checks the cache for recent data (if caching is enabled)
3. If cache miss, fetches data from 9GAG's internal API endpoint
4. Caches the API response for future requests
5. Parses the JSON response and extracts post information
6. Generates an RSS 2.0 XML feed with:
   - Post titles and links
   - Publication dates
   - Images (as enclosures)
   - Upvote and comment counts
   - Categories and tags
   - Author information
7. Returns the RSS feed with appropriate caching headers

### Combined Feed
1. Parses multiple category names from query parameter
2. Fetches posts from each category in parallel (with caching)
3. Combines all posts and sorts by publication date
4. Removes duplicate posts (by ID)
5. Limits to requested number of posts
6. Generates a single RSS feed with combined content

## Caching System

The worker implements a **two-layer caching system** to minimize load on 9GAG servers:

### Configuration

Edit the `CONFIG` object in `src/index.js`:

```javascript
const CONFIG = {
  // Cache duration for RSS feeds in seconds (default: 10 minutes)
  CACHE_DURATION: 600,
  
  // Cache duration for API responses in seconds (default: 5 minutes)
  API_CACHE_DURATION: 300,
  
  // Enable/disable caching globally
  CACHE_ENABLED: true,
};
```

### How Caching Works

1. **API Response Cache** (5 minutes by default)
   - Raw 9GAG API responses are cached
   - Shared across all feed types for the same category
   - Reduces redundant API calls

2. **RSS Feed Cache** (10 minutes by default)
   - Generated RSS XML is cached by browsers/clients
   - Controlled via `Cache-Control` header

3. **Cache Bypass**
   - Add `?nocache=1` to any URL to force fresh data
   - Useful for testing or getting latest posts immediately

### Benefits

- 🚀 **Faster response times** (cached responses return in <10ms)
- 💰 **Reduced API usage** (stays well within free tier limits)
- 🛡️ **Rate limit protection** (avoids hitting 9GAG's rate limits)
- 🌍 **Better for everyone** (reduces load on 9GAG servers)

## Technical Details

- **Runtime**: Cloudflare Workers (V8 isolates)
- **API**: Uses 9GAG's internal API (`/v1/group-posts/group/{section}/type/{type}`)
- **Format**: RSS 2.0 with Atom and Dublin Core namespaces
- **Caching**: 
  - API responses: 5 minutes (configurable)
  - RSS feeds: 10 minutes (configurable)
  - Uses Cloudflare's Cache API for storage
- **Performance**: 
  - Cached responses: <10ms
  - Fresh API calls: ~200-500ms
  - Combined feeds: Parallel fetching for speed
- **Rate Limiting**: Respects Cloudflare's free tier limits (100K requests/day)

## Limitations

- This uses 9GAG's internal API which may change without notice
- Limited to Cloudflare Workers free tier limits (100,000 requests/day)
- Posts are cached for 10 minutes to reduce API calls
- Maximum 50 posts per feed

## Customization

Edit `wrangler.toml` to customize:
```toml
[vars]
FEED_TITLE = "Your Custom Title"
FEED_DESCRIPTION = "Your custom description"
```

## License

MIT License - Feel free to use and modify!

## Disclaimer

This project is not affiliated with 9GAG. It uses publicly accessible API endpoints. Please use responsibly and respect 9GAG's terms of service.
