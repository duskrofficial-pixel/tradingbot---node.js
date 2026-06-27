# Sweep + CISD Trading Signal Bot (Node.js Daemon)

A lightweight, production-ready, 24/7 background service that replicates the exact strategy rules of the Sweep + CISD trading bot client. Designed to be deployed on any server, cloud platform, or virtual private server (VPS).

This Node.js version is completely decoupled from any browser dependencies (no DOM, `window`, or browser contexts). It runs efficiently in the background under process managers like **PM2**.

---

## 🚀 Quick Start

### 1. Installation

Install Node.js (version 18 or above recommended) on your machine or server.

```bash
# Clone or navigate to this folder
cd TRADINGBOT-NODE.JS

# Install runtime dependencies
npm install
```

### 2. Configure Environment Settings

Copy the sample environment file to `.env`:

```bash
cp .env.example .env
```

Open the newly created `.env` file and configure:
- **`DISCORD_WEBHOOK_URL`**: Your Discord server webhook integrations URL.
- **`TIMEFRAME`**: Timeframe interval for trading candlestick sweeps (e.g. `15m`, `1h`, `4h`).
- **`CRYPTO_SYMBOLS`**: Comma-separated Binance crypto perpetual symbols.
- **`STOCK_SYMBOLS`**: Comma-separated Bybit stock perpetual CFD symbols.
- **`GOLD_ENABLED`**: Enable/Disable Bybit Gold spot/perpetual (`XAUUSDT`).

---

## 🏃 Run the Application

### Option A: Standard Run (Development)

Run directly in the foreground to monitor live output and logs in real-time:

```bash
npm start
```

### Option B: Production Daemon Run (PM2)

For production deployment (running 24/7 in the background with auto-restart on system crash or server reboot), it is highly recommended to use **PM2**:

```bash
# 1. Install PM2 globally on the server
npm install -g pm2

# 2. Start the daemon using our preconfigured ecosystem script
pm2 start ecosystem.config.js

# 3. Enable startup boot hook script generation
pm2 startup

# (Copy-paste the command returned by `pm2 startup` into your command prompt)

# 4. Save current daemon list config for persistence across system reboots
pm2 save
```

#### Handy PM2 Commands

- View live daemon console: `pm2 logs`
- Check processor state: `pm2 list`
- Stop the trading bot: `pm2 stop sweep-cisd-bot`
- Restart the bot: `pm2 restart sweep-cisd-bot`

---

## ☁️ How to Deploy on Google Cloud (Free Tier Tutorial)

Google Cloud Platform (GCP) provides an **Always Free Compute Engine Instance** (e2-micro) which is perfect for running this trading bot daemon 24/7.

### Step 1: Create a Google Cloud Account
1. Visit [Google Cloud](https://cloud.google.com/) and click **Get started for free**.
2. Sign in with a Google account and complete the signup (you will need to provide a credit card, but Google will not charge you unless you manually upgrade to a paid account).

### Step 2: Create a VM Instance
1. Go to the console menu and select **Compute Engine** → **VM Instances**.
2. Click **Create Instance**.
3. Configure the VM to fit the **Always Free** tier parameters:
   - **Name**: `trading-bot`
   - **Region**: Choose one of: `us-central1` (Iowa), `us-east1` (South Carolina), or `us-west1` (Oregon).
   - **Zone**: Any zone in the selected region.
   - **Machine type**: `e2-micro` (2 vCPUs, 1 GB RAM).
   - **Boot disk**: Click *Change*, set:
     - **Operating System**: `Ubuntu`
     - **Version**: `Ubuntu 22.04 LTS` (or newer)
     - **Boot disk type**: `Standard persistent disk` (NOT Balanced/SSD)
     - **Size (GB)**: `30` (Free tier limit is 30 GB total).
4. Click **Create** at the bottom. Wait a couple of minutes for your server to spin up.

### Step 3: Install Node.js and PM2
1. In the Compute Engine page, find your instance and click the **SSH** button in the row to open a terminal in your browser.
2. In the VM terminal window, install Node.js:
   ```bash
   # Update package manager repositories
   sudo apt update
   
   # Install Node.js (NodeSource repository method)
   curl -fsSL https://deb.nodesource.com/setup_18.x | sudo -E bash -
   sudo apt install -y nodejs
   
   # Confirm installation
   node -v
   npm -v
   ```

### Step 4: Transfer Bot Code and Run
1. Clone your repository containing the code onto the VM, or create files directly:
   ```bash
   # Create a directory for the bot
   mkdir trading-bot && cd trading-bot
   ```
2. Recreate your files or clone/FTP them inside.
3. Once the files are in place:
   ```bash
   # Install dependencies
   npm install
   
   # Configure environment variables
   nano .env
   # (Paste/edit settings and press Ctrl+O followed by Ctrl+X to save and exit)
   ```
4. Start with PM2:
   ```bash
   # Install PM2
   sudo npm install -g pm2
   
   # Run process
   pm2 start ecosystem.config.js
   
   # Configure boot system hook
   pm2 startup systemd
   # (Copy the line starting with "sudo env PATH..." from PM2's terminal output, paste it, and run it)
   
   # Save settings
   pm2 save
   ```
5. Check logs:
   ```bash
   pm2 logs
   ```
Your bot is now running 24/7 on Google Cloud for free!

---

## 🪵 Production Logs & Diagnostics

- **Bot Logs**: Log files are generated automatically in the `logs/` directory.
  - Files are rotated daily as `logs/bot-YYYY-MM-DD.log`.
- **System Diagnostics**: Memory footprints and tracker metrics are logged to the file periodically to ensure zero leaks on long runs.
- **WebSocket Reconnection**: Websockets automatically handle disconnects using an exponential backoff reconnect handler.
- **Global Error Protection**: Features handlers for `uncaughtException` and `unhandledRejection` so background promises never crash your execution threads.
