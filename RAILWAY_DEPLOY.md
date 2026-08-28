# Deploy Melastar Discord Bot on Railway

This archive contains the bot API, the internal database and API packages, the workspace lockfile, and Railway configuration.

## 1. Create the Railway service

Extract this ZIP, push the extracted project to a GitHub repository, then create a Railway service from that repository. Railway will use `railway.json` automatically.

The configured commands are:

```text
Build: pnpm --filter @workspace/api-server run build
Start: pnpm --filter @workspace/api-server run start
```

Railway detects `pnpm-lock.yaml` and installs the workspace dependencies before the build.

## 2. Add environment variables

Add these variables in the Railway service's Variables settings:

```text
DISCORD_TOKEN=your-discord-bot-token
DISCORD_CLIENT_ID=your-discord-application-client-id
DATABASE_URL=your-postgresql-connection-string
```

Railway provides `PORT` automatically. Do not put Discord tokens or database passwords in the repository.

## 3. Provision PostgreSQL and create the table

Add a PostgreSQL service in the same Railway project and set `DATABASE_URL` to the PostgreSQL connection string exposed by that service.

After the first install, run this command once from the Railway service shell or a one-off command:

```bash
pnpm --filter @workspace/db run push
```

Then redeploy/restart the bot service.

## 4. Discord bot settings

The bot requires the `Guilds` and `Guild Messages` gateway intents used by the source. The bot is restricted to Discord server ID `1519948122455806052`; if it is added to another server, it leaves automatically.

## Notes

- The Discord token is read only from `DISCORD_TOKEN`.
- The bot registers the `/giveaway` command globally on startup.
- Giveaway participants and winners are stored in PostgreSQL.
- The public legal website is not needed to run the Discord bot and is not included in this Railway bot package.
