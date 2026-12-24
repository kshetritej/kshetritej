# Tej Kshetri

I build and ship web products at [Basilpot](https://basilpot.com).

- [**Wepilo**](https://wepilo.app): content system for travel agencies.
- [**Aunlike**](https://kshetritej.com.np/aunlike/): private journal for iPhone, with every post stamped with its time and place.
- [**Launchbunch**](https://launchbunch.com): business reviews where each reviewer has a trust score.
- [**TravelFast**](https://travelfast.app): peer-to-peer vehicle rental marketplace.
- [**Reviewpot**](https://review.basilpot.com): QR page where customers pick options and get a review draft to edit and post.
- [**Fullbleed**](https://fullbleed.basilpot.com): stores small pieces of site content (hours, notices, prices) and serves them to any site, no CMS needed.
- [**Writing**](https://kshetritej.com.np/writing/): essays and technical notes.

[Portfolio](https://kshetritej.com.np) · [X](https://x.com/kshetritej_) · [LinkedIn](https://linkedin.com/in/kshetritej)

## Site

The source for [kshetritej.com.np](https://kshetritej.com.np). Home page content lives in `src/data/site.ts`; posts come from the [Fullbleed](https://fullbleed.basilpot.com) CMS at build time.

```bash
cp .env.example .env   # add your Fullbleed publishable key
pnpm install
pnpm dev
```

On Cloudflare, set `FULLBLEED_API_KEY` as a **build** environment variable.
