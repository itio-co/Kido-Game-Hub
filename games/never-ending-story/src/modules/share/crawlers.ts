/** Known preview crawlers. Their fetches must not count as visits. */
const CRAWLER = /facebookexternalhit|facebot|twitterbot|line[\/\s]|line-poker|linkedinbot|slackbot|slack-img|whatsapp|discordbot|telegrambot|applebot|googlebot|bingbot|baiduspider|yandex(?:bot|images)|ia_archiver|pinterestbot|vkshare|skypeuripreview|embedly|quora link preview|outbrain|rogerbot|showyoubot|redditbot|applebot|semrushbot|ahrefsbot|petalbot|bytespider/i;

export function isCrawlerUa(ua: string | null | undefined): boolean {
  return !!ua && CRAWLER.test(ua);
}
