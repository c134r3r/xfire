intro.webm      menu music of XFIRE (Opus, 96 kbit/s)
intro.mp3       the same for browsers that do not play WebM; intro.webm is made from it:
                ffmpeg -i intro.mp3 -c:a libopus -b:a 96k intro.webm
background.mp3  not used: in battle audio.js plays
