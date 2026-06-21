/**
 * 9GAG RSS Feed Generator
 * A Cloudflare Worker that fetches posts from 9GAG and generates an RSS feed
 */

// Configuration
const CONFIG = {
  // Cache duration in seconds (default: 10 minutes)
  CACHE_DURATION: 600,
  
  // Enable/disable caching
  CACHE_ENABLED: true,
  
  // Cache API requests separately
  API_CACHE_DURATION: 300, // 5 minutes for API responses
};

// Generate cache key for API requests
function getCacheKey(section, type) {
  return `9gag-api-${section}-${type}`;
}

// Fetch posts from a specific section and type with caching
async function fetchPosts(section, type, limit, useCache = true) {
  const cacheKey = getCacheKey(section, type);
  
  // Try to get from cache if enabled
  if (CONFIG.CACHE_ENABLED && useCache) {
    const cache = caches.default;
    const cacheUrl = `https://cache.9gag-rss/${cacheKey}`;
    const cachedResponse = await cache.match(cacheUrl);
    
    if (cachedResponse) {
      console.log(`Cache HIT for ${section}/${type}`);
      const data = await cachedResponse.json();
      return data.slice(0, limit);
    }
    
    console.log(`Cache MISS for ${section}/${type}`);
  }
  
  // Fetch from 9GAG API
  const apiUrl = `https://9gag.com/v1/group-posts/group/${section}/type/${type}`;
  
  const response = await fetch(apiUrl, {
    headers: {
      'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
      'Accept': 'application/json'
    }
  });
  
  if (!response.ok) {
    throw new Error(`9GAG API returned ${response.status} for ${section}/${type}`);
  }
  
  const data = await response.json();
  
  if (!data.data || !data.data.posts) {
    throw new Error(`Invalid response from 9GAG API for ${section}/${type}`);
  }
  
  const posts = data.data.posts;
  
  // Store in cache if enabled
  if (CONFIG.CACHE_ENABLED && useCache) {
    const cache = caches.default;
    const cacheUrl = `https://cache.9gag-rss/${cacheKey}`;
    const cacheResponse = new Response(JSON.stringify(posts), {
      headers: {
        'Content-Type': 'application/json',
        'Cache-Control': `public, max-age=${CONFIG.API_CACHE_DURATION}`
      }
    });
    await cache.put(cacheUrl, cacheResponse);
    console.log(`Cached ${posts.length} posts for ${section}/${type}`);
  }
  
  return posts.slice(0, limit);
}

// Handle combined feed from multiple categories
async function handleCombinedFeed(request, url, env) {
  try {
    // Parse query parameters
    const categories = url.searchParams.get('categories') || 'default';
    const type = url.searchParams.get('type') || 'hot';
    const limit = Math.min(Math.max(parseInt(url.searchParams.get('limit') || '10'), 1), 50);
    const perCategory = Math.min(Math.max(parseInt(url.searchParams.get('perCategory') || limit.toString()), 1), 50);
    const bypassCache = url.searchParams.get('nocache') === '1';
    
    // Split categories by comma
    const categoryList = categories.split(',').map(c => c.trim()).filter(c => c);
    
    if (categoryList.length === 0) {
      return new Response('Error: No valid categories provided', {
        status: 400,
        headers: { 'Content-Type': 'text/plain' }
      });
    }
    
    // Validate type
    if (!['hot', 'trending', 'fresh'].includes(type)) {
      return new Response('Error: Type must be hot, trending, or fresh', {
        status: 400,
        headers: { 'Content-Type': 'text/plain' }
      });
    }
    
    // Fetch posts from all categories in parallel
    const fetchPromises = categoryList.map(category => 
      fetchPosts(category, type, perCategory, !bypassCache)
        .catch(err => {
          console.error(`Failed to fetch ${category}:`, err);
          return []; // Return empty array on error
        })
    );
    
    const results = await Promise.all(fetchPromises);
    
    // Combine all posts
    let allPosts = [];
    results.forEach(posts => {
      allPosts = allPosts.concat(posts);
    });
    
    if (allPosts.length === 0) {
      return new Response('Error: No posts found', {
        status: 500,
        headers: { 'Content-Type': 'text/plain' }
      });
    }
    
    // Sort by creation time (newest first)
    allPosts.sort((a, b) => b.creationTs - a.creationTs);
    
    // Limit total posts
    allPosts = allPosts.slice(0, limit);
    
    // Remove duplicates by ID
    const uniquePosts = [];
    const seenIds = new Set();
    for (const post of allPosts) {
      if (!seenIds.has(post.id)) {
        seenIds.add(post.id);
        uniquePosts.push(post);
      }
    }
    
    // Generate RSS feed
    const feedTitle = `9GAG Combined - ${categoryList.join(', ')}`;
    const rss = generateRSS(uniquePosts, request.url, feedTitle, type, categoryList.join(', '));
    
    return new Response(rss, {
      headers: {
        'Content-Type': 'application/rss+xml; charset=utf-8',
        'Cache-Control': `public, max-age=${CONFIG.CACHE_DURATION}`,
        'Access-Control-Allow-Origin': '*',
        'X-Content-Type-Options': 'nosniff',
        'X-Cache-Status': bypassCache ? 'BYPASS' : 'ENABLED',
        'X-Combined-Categories': categoryList.length.toString()
      }
    });
    
  } catch (error) {
    console.error('Error generating combined RSS feed:', error);
    
    return new Response(`Error: ${error.message}`, {
      status: 500,
      headers: { 'Content-Type': 'text/plain' }
    });
  }
}

// Helper function to escape XML special characters
function escapeXml(unsafe) {
  if (!unsafe) return '';
  return unsafe
    .toString()
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

// Format date to RFC 822 format (required for RSS)
function toRFC822(timestamp) {
  const date = new Date(timestamp * 1000);
  return date.toUTCString();
}

// Generate RSS XML from posts data
function generateRSS(posts, baseUrl, feedTitle, feedType, section) {
  const now = new Date().toUTCString();
  
  // Build dynamic feed title
  const title = section 
    ? `9GAG ${feedType.charAt(0).toUpperCase() + feedType.slice(1)} - ${section.charAt(0).toUpperCase() + section.slice(1)}`
    : `9GAG ${feedType.charAt(0).toUpperCase() + feedType.slice(1)} Posts`;
  
  const items = posts.map(post => {
    const postTitle = escapeXml(post.title || 'Untitled Post');
    const link = `https://9gag.com/gag/${post.id}`;
    const pubDate = toRFC822(post.creationTs);
    
    // Get the best available image
    let imageUrl = null;
    let imageType = 'image/jpeg';
    
    if (post.images?.image700?.url) {
      imageUrl = post.images.image700.url;
    } else if (post.images?.image460?.url) {
      imageUrl = post.images.image460.url;
    }
    
    // Determine image type from URL
    if (imageUrl) {
      if (imageUrl.includes('.webp')) imageType = 'image/webp';
      else if (imageUrl.includes('.png')) imageType = 'image/png';
      else if (imageUrl.includes('.gif')) imageType = 'image/gif';
    }
    
    // Build content description with image and metadata
    let contentParts = [];
    
    if (imageUrl) {
      contentParts.push(`<img src="${escapeXml(imageUrl)}" alt="${postTitle}" style="max-width:100%;height:auto;display:block;margin-bottom:10px;"/>`);
    }
    
    if (post.description && post.description !== post.title) {
      contentParts.push(`<p>${escapeXml(post.description)}</p>`);
    }
    
    // Add post type and tags
    if (post.type) {
      contentParts.push(`<p><strong>Type:</strong> ${escapeXml(post.type)}</p>`);
    }
    
    // Add metadata
    const upvotes = post.upVoteCount || 0;
    const comments = post.commentsCount || 0;
    contentParts.push(`<p>👍 ${upvotes.toLocaleString()} upvotes | 💬 ${comments.toLocaleString()} comments</p>`);
    
    // Add tags if available
    if (post.tags && post.tags.length > 0) {
      const tagList = post.tags.map(tag => `#${escapeXml(tag.key)}`).join(' ');
      contentParts.push(`<p><small>${tagList}</small></p>`);
    }
    
    const contentDescription = contentParts.join('\n');

    // Build item XML with proper formatting
    let itemXml = `    <item>
      <title>${postTitle}</title>
      <link>${link}</link>
      <guid isPermaLink="true">${link}</guid>
      <pubDate>${pubDate}</pubDate>
      <description><![CDATA[${contentDescription}]]></description>`;
    
    // Add enclosure for image if available
    if (imageUrl) {
      itemXml += `
      <enclosure url="${escapeXml(imageUrl)}" type="${imageType}"/>`;
    }
    
    // Add category/section
    if (post.sections && post.sections.length > 0) {
      post.sections.forEach(sec => {
        itemXml += `
      <category>${escapeXml(sec.name || sec.url)}</category>`;
      });
    }
    
    // Add author if available
    if (post.creator?.username) {
      itemXml += `
      <author>${escapeXml(post.creator.username)}</author>`;
    }
    
    itemXml += `
    </item>`;
    
    return itemXml;
  }).join('\n');

  // Return properly formatted RSS 2.0 XML
  return `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" 
     xmlns:atom="http://www.w3.org/2005/Atom"
     xmlns:content="http://purl.org/rss/1.0/modules/content/"
     xmlns:dc="http://purl.org/dc/elements/1.1/">
  <channel>
    <title>${escapeXml(title)}</title>
    <link>https://9gag.com</link>
    <description>Latest ${feedType} posts from 9GAG${section ? ' - ' + section : ''}</description>
    <language>en-us</language>
    <lastBuildDate>${now}</lastBuildDate>
    <ttl>10</ttl>
    <atom:link href="${escapeXml(baseUrl)}" rel="self" type="application/rss+xml"/>
${items}
  </channel>
</rss>`;
}

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    
    // Handle different endpoints
    if (url.pathname === '/') {
      return new Response(`
        <!DOCTYPE html>
        <html>
          <head>
            <title>9GAG RSS Feed Generator</title>
            <style>
              body { font-family: system-ui, -apple-system, sans-serif; max-width: 800px; margin: 50px auto; padding: 20px; line-height: 1.6; }
              code { background: #f4f4f4; padding: 2px 6px; border-radius: 3px; }
              .endpoint { background: #f8f8f8; padding: 15px; margin: 10px 0; border-radius: 5px; }
              h1 { color: #333; }
              a { color: #0066cc; }
            </style>
          </head>
          <body>
            <h1>🎉 9GAG RSS Feed Generator</h1>
            <p>This Cloudflare Worker generates RSS feeds from 9GAG posts.</p>
            
            <h2>📡 Available Endpoints:</h2>
            
            <div class="endpoint">
              <strong>Hot Posts:</strong><br/>
              <code>${url.origin}/feed/hot</code><br/>
              <a href="/feed/hot">View Feed</a>
            </div>
            
            <div class="endpoint">
              <strong>Trending Posts:</strong><br/>
              <code>${url.origin}/feed/trending</code><br/>
              <a href="/feed/trending">View Feed</a>
            </div>
            
            <div class="endpoint">
              <strong>Fresh Posts:</strong><br/>
              <code>${url.origin}/feed/fresh</code><br/>
              <a href="/feed/fresh">View Feed</a>
            </div>
            
            <div class="endpoint">
              <strong>Specific Section:</strong><br/>
              <code>${url.origin}/feed/hot/funny</code><br/>
              <code>${url.origin}/feed/hot/gaming</code><br/>
              <code>${url.origin}/feed/hot/nsfw</code>
            </div>
            
            <div class="endpoint">
              <strong>🌟 Combined Feed (Multiple Categories):</strong><br/>
              <code>${url.origin}/feed/combined?categories=funny,gaming&limit=20</code><br/>
              <a href="/feed/combined?categories=funny,gaming&limit=10">View Combined Feed</a>
            </div>
            
            <h2>🚀 Usage:</h2>
            <p>Add any of the feed URLs above to your RSS reader!</p>
            
            <h2>💡 Query Parameters:</h2>
            
            <h3>Single Feed:</h3>
            <ul>
              <li><code>?limit=20</code> - Number of posts to load (default: 10, min: 1, max: 50)</li>
            </ul>
            
            <h3>Combined Feed:</h3>
            <ul>
              <li><code>?categories=funny,gaming,wtf</code> - Comma-separated category names (required)</li>
              <li><code>?type=hot</code> - Feed type: hot, trending, or fresh (default: hot)</li>
              <li><code>?limit=30</code> - Total posts in combined feed (default: 10, max: 50)</li>
              <li><code>?perCategory=5</code> - Posts per category before merging (default: same as limit)</li>
            </ul>
            
            <h3>Cache Control:</h3>
            <ul>
              <li><code>?nocache=1</code> - Bypass cache and fetch fresh data from 9GAG</li>
            </ul>
            
            <h2>⚡ Caching:</h2>
            <p>
              Responses are cached for <strong>10 minutes</strong> to reduce load on 9GAG servers 
              and improve response times. API responses are cached separately for <strong>5 minutes</strong>.
            </p>
            <p>
              <small>You can configure cache duration in the worker code (CONFIG object).</small>
            </p>
            
            <h2>📝 Examples:</h2>
            
            <h3>Single Category:</h3>
            <div class="endpoint">
              <code>${url.origin}/feed/hot?limit=5</code> - Get 5 hot posts<br/>
              <code>${url.origin}/feed/trending?limit=25</code> - Get 25 trending posts<br/>
              <code>${url.origin}/feed/hot/funny?limit=15</code> - Get 15 hot funny posts
            </div>
            
            <h3>Combined Categories:</h3>
            <div class="endpoint">
              <code>${url.origin}/feed/combined?categories=funny,gaming</code><br/>
              <small>Get 10 posts from funny + gaming</small><br/><br/>
              
              <code>${url.origin}/feed/combined?categories=funny,wtf,gaming&limit=30</code><br/>
              <small>Get 30 posts total from 3 categories</small><br/><br/>
              
              <code>${url.origin}/feed/combined?categories=funny,gaming&type=trending&limit=20</code><br/>
              <small>Get 20 trending posts from funny + gaming</small><br/><br/>
              
              <code>${url.origin}/feed/combined?categories=funny,gaming,wtf&perCategory=5&limit=15</code><br/>
              <small>Get 5 posts from each category, then merge and limit to 15 total</small>
            </div>
            
            <h2>📂 Popular Categories:</h2>
            <p>
              <code>funny</code>, <code>gaming</code>, <code>wtf</code>, <code>awesome</code>, 
              <code>nsfw</code>, <code>comic</code>, <code>anime-manga</code>, <code>movie-tv</code>, 
              <code>meme</code>, <code>girl</code>, <code>wholesome</code>, <code>gif</code>
            </p>
            
            <p><small>Built with Cloudflare Workers | <a href="https://github.com">Source Code</a></small></p>
          </body>
        </html>
      `, {
        headers: { 'Content-Type': 'text/html; charset=utf-8' }
      });
    }
    
    // Handle combined feed endpoint
    if (url.pathname === '/feed/combined') {
      return handleCombinedFeed(request, url, env);
    }
    
    // Parse feed request
    const pathMatch = url.pathname.match(/^\/feed\/(hot|trending|fresh)(?:\/(.+))?$/);
    
    if (!pathMatch) {
      return new Response('404 Not Found\n\nTry /feed/hot, /feed/trending, /feed/fresh, or /feed/combined', {
        status: 404,
        headers: { 'Content-Type': 'text/plain' }
      });
    }
    
    const [, type, section] = pathMatch;
    
    // Parse query parameters
    const limit = Math.min(Math.max(parseInt(url.searchParams.get('limit') || '10'), 1), 50);
    
    try {
      // Build 9GAG API URL
      const gagSection = section || 'default';
      
      // Check if we should bypass cache (for testing/debugging)
      const bypassCache = url.searchParams.get('nocache') === '1';
      
      // Fetch posts
      const posts = await fetchPosts(gagSection, type, limit, !bypassCache);
      
      // Generate RSS feed with proper metadata
      const rss = generateRSS(posts, request.url, env.FEED_TITLE, type, section);
      
      return new Response(rss, {
        headers: {
          'Content-Type': 'application/rss+xml; charset=utf-8',
          'Cache-Control': `public, max-age=${CONFIG.CACHE_DURATION}`,
          'Access-Control-Allow-Origin': '*',
          'X-Content-Type-Options': 'nosniff',
          'X-Cache-Status': bypassCache ? 'BYPASS' : 'ENABLED'
        }
      });
      
    } catch (error) {
      console.error('Error generating RSS feed:', error);
      
      return new Response(`Error: ${error.message}`, {
        status: 500,
        headers: { 'Content-Type': 'text/plain' }
      });
    }
  }
};
