const DEFAULT_ALBUM_ART = "/images/disc-fill.svg";
const albumArtCache = new Map();

function get(obj, key) {
    return key.split(".").reduce(function(o, x) {
        return (typeof o == "undefined" || o === null) ? o : o[x];
    }, obj);
}

async function fetchJSON(url) {
    const response = await fetch(url);
    if (!response.ok) throw new Error(`${response.status} ${url}`);
    return response.json();
}

function luceneQuote(value) {
    return `"${value.replace(/[\\"]/g, "\\$&")}"`;
}

async function findReleaseGroupId(artist, album, trackName) {
    const info = await fetchJSON(`https://libre.fm/2.0/?method=track.getInfo&artist=${encodeURIComponent(artist)}&track=${encodeURIComponent(trackName)}&format=json`);
    const recordingId = get(info, "track.mbid");
    if (recordingId) {
        const recording = await fetchJSON(`https://musicbrainz.org/ws/2/recording/${recordingId}?inc=release-groups&fmt=json`);
        const match = (recording["release-groups"] || [])
            .find(group => group.title.toLowerCase() === album.toLowerCase());
        if (match) return match.id;
    }

    const query = encodeURIComponent(`releasegroup:${luceneQuote(album)} AND artist:${luceneQuote(artist)}`);
    const search = await fetchJSON(`https://musicbrainz.org/ws/2/release-group/?query=${query}&limit=1&fmt=json`);
    const best = get(search, "release-groups.0");
    return best && best.score >= 90 ? best.id : null;
}

async function albumArtURL(track, artist, album) {
    const listed = get(track, "image.2.#text");
    if (listed) return listed;
    if (!album) return DEFAULT_ALBUM_ART;

    const key = `${artist}\u0000${album}`;
    if (!albumArtCache.has(key)) {
        const lookup = findReleaseGroupId(artist, album, track.name).then(id =>
            id ? `https://coverartarchive.org/release-group/${id}/front-250` : DEFAULT_ALBUM_ART);
        lookup.catch(() => albumArtCache.delete(key));
        albumArtCache.set(key, lookup);
    }
    return albumArtCache.get(key).catch(() => DEFAULT_ALBUM_ART);
}

async function updateNowPlaying(data){
    const tracks = data.recenttracks.track;
    const track = Array.isArray(tracks) ? tracks[0] : tracks;

    const trackName = track.name;
    const trackArtist = get(track, "artist.#text") || get(track, "artist.name");
    const trackArtistURL = get(track, "artist.url") || track.url.replace(/\/(album|track)\/.*$/, "");
    const trackAlbum = get(track, "album.#text");
    const currentlyPlaying = get(track, "@attr.nowplaying");
    const trackURL = track.url;

    const updateMap = {
        "status": currentlyPlaying,
        "song": trackName,
        "artist": trackArtist,
        "album": "the album " + trackAlbum,
    }

    const wrapper = document.querySelector("#last-fm-now-playing");
    const dests = wrapper.querySelectorAll("span");

    const statusElement = wrapper.querySelector('.status')
        .textContent = currentlyPlaying ? "am currently listening" : "most recently listened to";

    const artistNameElement = wrapper.querySelector('.artist a');
    artistNameElement.setAttribute('href', trackArtistURL);
    artistNameElement.textContent = trackArtist;

    const trackNameElement = wrapper.querySelector('.song').textContent = trackName;
    const albumNameElement = wrapper.querySelector('.album').textContent = trackAlbum;

    wrapper.querySelector('.song-link a').setAttribute('href', trackURL);
    wrapper.querySelector('.song-link').hidden = false;

    const imageElement = wrapper.getElementsByClassName('album-art')[0];
    imageElement.onerror = () => {
        if (imageElement.getAttribute('src') !== DEFAULT_ALBUM_ART) {
            imageElement.setAttribute('src', DEFAULT_ALBUM_ART);
        }
    };
    imageElement.setAttribute('src', await albumArtURL(track, trackArtist, trackAlbum));
}

async function fetchNowPlaying() {
    url = "https://libre.fm/2.0/?method=user.getRecentTracks&user=eightbitraptor&format=json&limit=1"
    const request = await fetch(url);
    const data = await request.json();
    return data
}

// Update Last.fm now playing once on page load and then every 5 minutes.
// Lol that anyone's going to be on this site for more than 5 minutes
window.addEventListener('load',() => {
    fetchNowPlaying().then(updateNowPlaying);
});
window.setInterval(() => {
    fetchNowPlaying().then(updateNowPlaying);
}, 5 * 60 * 1000);
