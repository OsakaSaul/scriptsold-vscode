async function profile(u) {
  const res = await fetch(`https://nubela.co/proxycurl/api/v2/linkedin?url=${encodeURIComponent(u)}`, { headers: { Authorization: `Bearer ${process.env.PROXYCURL_API_KEY}` } });
  return res.json();
}
export { profile };
