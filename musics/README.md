# Music

Put your MP3 files in this folder to play them on **Rocket's Hideout Radio**.

## Synchronized radio

Some friends want to bring their own Pip-Boys along, so I added a way for us to pick up the same broadcast. Each Pip-Boy plays its own copy of the MP3s. The server shares the station's schedule and clock so you can tune in partway through a song and hear the same bit as everyone else.

### Set up a station on your local network

Put the same MP3 files in the `musics/` folder of each Pip-Boy. Generate the station playlist once on a machine that has the files, Node.js and `ffprobe` installed. Run the command from the repo root.

```sh
node radio/build-playlist.mjs ./musics > playlist.json
```

Copy `playlist.json` to the machine hosting the station and run the server from the repo root on that machine. Replace `192.168.1.50` with its local IP address in the commands below. Keep the same playlist file when restarting the server so the broadcast stays on schedule.

```sh
PIPBOY_RADIO_HOST=192.168.1.50 node radio/server.mjs playlist.json
```

Start each Pip-Boy from the repo root with the station URL. On Raspberry Pi or Linux, use the following command.

```sh
PIPBOY_RADIO_URL=http://192.168.1.50:8588/station npm start
```

On Windows, use these PowerShell commands.

```powershell
$env:PIPBOY_RADIO_URL = 'http://192.168.1.50:8588/station'
npm start
```

Open the **Radio** tab and turn on **Rocket's Hideout Radio** on each Pip-Boy to listen to the broadcast together.

### When the connection drops

If the server is unavailable at startup, the radio plays its own shuffled playlist and joins the broadcast when it can reach the server. If the connection drops after that, it keeps following the schedule it already received for as long as the application stays open.
