<div align="center">

# 📍 Meet in the Middle

### Stop arguing about where to meet. Let the map decide.

Drop in where everyone is starting from, and get the **3 best places** to meet,<br>
ranked by how fair the trip is for everyone.

![Next.js](https://img.shields.io/badge/Next.js-16-black?logo=nextdotjs)
![React](https://img.shields.io/badge/React-18-61DAFB?logo=react&logoColor=white)
![TypeScript](https://img.shields.io/badge/TypeScript-blue?logo=typescript&logoColor=white)
![Leaflet](https://img.shields.io/badge/Map-Leaflet-199900?logo=leaflet&logoColor=white)

</div>

<!-- 📸 Add a screenshot or GIF here:
<p align="center"><img src="docs/demo.gif" width="800" alt="Meet in the Middle demo" /></p>
-->

---

## ✨ How it works

<table>
<tr>
<td align="center" width="25%">

### 1️⃣
**Add people**<br>
Type each person's starting point (up to 8)

</td>
<td align="center" width="25%">

### 2️⃣
**Pick a vibe**<br>
☕ Café · 🍽️ Restaurant · 🍺 Bar · 📚 Library

</td>
<td align="center" width="25%">

### 3️⃣
**Choose fairness**<br>
Nobody far, or least total travel

</td>
<td align="center" width="25%">

### 4️⃣
**Get 3 spots**<br>
With real drive times and routes on the map

</td>
</tr>
</table>

---

## 🎯 Two ways to be "fair"

| | 🤝 **Nobody far** | ➕ **Least total** |
|---|---|---|
| **Goal** | Shortest worst trip | Shortest combined travel |
| **Best when** | You don't want anyone stuck with a long drive | You want the group to spend less time travelling overall |

> 💡 Among places that are about equally convenient, the **better-reviewed** one wins.

---

## 🌟 Features

- 🗺️ **Live map** with colour-coded routes for every person
- ⏱️ **Real driving times and distances**, not just straight lines
- ⭐ **Google ratings** shown on results (optional)
- 🔎 **Address autocomplete** as you type
- 🎨 **Smooth animations** and an interactive glowing background
- 📱 **Works on phones** and respects reduced-motion settings

---

## 🚀 Run it yourself

```bash
# 1. Install
npm install

# 2. Add your keys
cp .env.example .env.local

# 3. Start
npm run dev
```

Then open **http://localhost:3000** 🎉

### 🔑 Keys

| Key | Needed? | What it does |
|---|---|---|
| `GEOAPIFY_API_KEY` | ✅ Yes | Address suggestions and finding places |
| `GOOGLE_MAPS_API_KEY` | ➖ Optional | Adds ratings and better popularity-based results |
| `OSRM_BASE_URL` | ➖ Optional | Use your own routing server |

> Both services have free tiers. Daily and monthly usage caps are built in (see `.env.example`) so you won't get surprise bills.

---

## 🧠 Under the hood

```mermaid
flowchart LR
    A[📍 Everyone's addresses] --> B[🎯 Find the geographic middle]
    B --> C[☕ Search nearby venues]
    C --> D[🚗 Check drive times for each person]
    D --> E[🏆 Rank and show top 3]
```

<details>
<summary><b>🔧 Tech stack</b></summary>

<br>

| Area | Tools |
|---|---|
| Framework | Next.js, React, TypeScript |
| Map | Leaflet with OpenStreetMap tiles |
| Animation | Framer Motion, GSAP, a custom WebGL shader |
| Addresses | Geoapify autocomplete (Photon as backup), Nominatim geocoding |
| Venues | Google Places (optional), Geoapify |
| Routing | OSRM |

</details>

<details>
<summary><b>📁 Project layout</b></summary>

<br>

```
app/          Pages and API routes (/meeting, /route, /suggest)
components/   UI: form, results cards, map, animated background
hooks/        Search, address suggestions, map and route logic
lib/geo/      Middle-point maths and venue ranking
lib/services/ Connections to Geoapify, Google, Nominatim, OSRM
lib/server/   Caching, rate limiting, logging, error handling
```

</details>

<details>
<summary><b>🛡️ Built to be kind to free services</b></summary>

<br>

- Results and routes are **cached** so repeated searches are instant
- Per-visitor **rate limits** protect the APIs
- Routing requests are **queued** to respect the public OSRM server's fair-use limits
- If Google is unavailable, it **falls back** to Geoapify automatically

> ⚠️ The public OSRM demo server is for light, non-commercial use. For heavy traffic, host your own.

</details>

---

## 🙏 Thanks to

Map data © [OpenStreetMap](https://www.openstreetmap.org/copyright) contributors ·
Routing by [OSRM](https://project-osrm.org/) ·
Places by [Geoapify](https://www.geoapify.com/) and [Google Maps](https://www.google.com/maps)

<div align="center">

<br>

Made with ☕ for everyone who's ever asked *"so where should we meet?"*

</div>