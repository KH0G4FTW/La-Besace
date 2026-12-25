// minuterie qui continue quand la fenêtre est cachée derrière le jeu
onmessage = e => setTimeout(() => postMessage(e.data.id), e.data.ms);
