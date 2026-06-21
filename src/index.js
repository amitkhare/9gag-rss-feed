/**
 * 9GAG RSS Feed Generator
 * A Cloudflare Worker that fetches posts from 9GAG and generates an RSS feed
 */

const NINEGAG_API = 'https://9gag.com/v1/group-posts/group/default/type/hot';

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
function generateRSS(posts, baseUrl) {
  const now = new Date().toUTCString();
  
  const items = posts.map(post => {
    const title = escapeXml(post.title);
    const link = `https://9gag.com/gag/${post.id}`;
    const description = escapeXml(post.description || post.title);
    const pubDate = toRFC822(post.creationTs);
    
    // Get image URL if available
    let imageHtml = '';
    if (post.images?.image700?.url) {
      imageHtml = `<img src="${escapeXml(post.images.image700.url)}" alt="${title}" style="max-width:100%;height:auto;"/><br/><br/>`;
    }
    
    // Build content description with image and metadata
    const contentDescription = `
      ${imageHtml}
      ${description}
      <br/><br/>
      👍 ${post.upVoteCount || 0} | 💬 ${post.commentsCount || 0}
    `.trim();

    return `
    <item>
      <title>${title}</title>
      <link>${link}</link>
      <guid isPermaLink="true">${link}</guid>
      <pubDate>${pubDate}</pubDate>
      <description><![CDATA[${contentDescription}]]></description>
      ${post.images?.image700?.url ? `<enclosure url="${escapeXml(post.images.image700.url)}" type="image/jpeg"/>` : ''}
    </item>`;
  }).join('\n');

  return `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">
  <channel>
    <title>9GAG Hot Posts</title>
    <link>https://9gag.com</link>
    <description>Latest hot posts from 9GAG</description>
    <language>en</language>
    <lastBuildDate>${now}</lastBuildDate>
    <atom:link href="${baseUrl}" rel="self" type="application/rss+xml"/>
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
            
            <h2>🚀 Usage:</h2>
            <p>Add any of the feed URLs above to your RSS reader!</p>
            
            <h2>💡 Parameters:</h2>
            <ul>
              <li><code>?limit=20</code> - Number of posts (default: 10, max: 50)</li>
            </ul>
            
            <p><small>Built with Cloudflare Workers | <a href="https://github.com">Source Code</a></small></p>
          </body>
        </html>
      `, {
        headers: { 'Content-Type': 'text/html; charset=utf-8' }
      });
    }
    
    // Parse feed request
    const pathMatch = url.pathname.match(/^\/feed\/(hot|trending|fresh)(?:\/(.+))?$/);
    
    if (!pathMatch) {
      return new Response('404 Not Found\n\nTry /feed/hot, /feed/trending, or /feed/fresh', {
        status: 404,
        headers: { 'Content-Type': 'text/plain' }
      });
    }
    
    const [, type, section] = pathMatch;
    const limit = Math.min(parseInt(url.searchParams.get('limit') || '10'), 50);
    
    try {
      // Build 9GAG API URL
      const gagSection = section || 'default';
      const apiUrl = `https://9gag.com/v1/group-posts/group/${gagSection}/type/${type}`;
      
      // Fetch posts from 9GAG API
      const response = await fetch(apiUrl, {
        headers: {
          'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
          'Accept': 'application/json'
        }
      });
      
      if (!response.ok) {
        throw new Error(`9GAG API returned ${response.status}`);
      }
      
      const data = await response.json();
      
      if (!data.data || !data.data.posts) {
        throw new Error('Invalid response from 9GAG API');
      }
      
      // Limit posts
      const posts = data.data.posts.slice(0, limit);
      
      // Generate RSS feed
      const rss = generateRSS(posts, request.url);
      
      return new Response(rss, {
        headers: {
          'Content-Type': 'application/rss+xml; charset=utf-8',
          'Cache-Control': 'public, max-age=600', // Cache for 10 minutes
          'Access-Control-Allow-Origin': '*'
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
