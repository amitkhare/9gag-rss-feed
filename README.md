# 9GAG RSS Feed Generator

A Cloudflare Worker that generates RSS feeds from 9GAG posts. Since 9GAG doesn't provide an official RSS feed, this worker fetches posts from their API and converts them to RSS format.

## Features

- ✨ Generates RSS 2.0 compliant feeds
- 🔥 Supports Hot, Trending, and Fresh posts
- 📂 Works with different sections (funny, gaming, etc.)
- 🖼️ Includes post images and metadata
- ⚡ Fast and serverless with Cloudflare Workers
- 💾 Caches responses for 10 minutes
- 🌐 CORS enabled for cross-origin requests

## Available Endpoints

- `/feed/hot` - Hot posts
- `/feed/trending` - Trending posts
- `/feed/fresh` - Fresh posts
- `/feed/hot/funny` - Hot posts from Funny section
- `/feed/hot/gaming` - Hot posts from Gaming section
- `/feed/hot/nsfw` - Hot NSFW posts

## Query Parameters

- `?limit=20` - Number of posts to fetch (default: 10, max: 50)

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

1. The worker receives a request for a feed
2. It fetches data from 9GAG's internal API endpoint
3. Parses the JSON response and extracts post information
4. Generates an RSS 2.0 XML feed with:
   - Post titles and links
   - Publication dates
   - Images (as enclosures)
   - Upvote and comment counts
5. Returns the RSS feed with appropriate caching headers

## Technical Details

- **Runtime**: Cloudflare Workers (V8 isolates)
- **API**: Uses 9GAG's internal API (`/v1/group-posts/group/{section}/type/{type}`)
- **Format**: RSS 2.0 with Atom namespace
- **Caching**: 10-minute cache via `Cache-Control` header
- **Rate Limiting**: Respects Cloudflare's free tier limits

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
