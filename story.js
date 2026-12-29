// História oficial de BACKROOMS TERROR — Kevillyn & Millon (Setor Zero)

export const PROLOGUE_CAPTIONS = {
  'pt-BR': [
    { start: 0, end: 2.2, text: '' },
    { start: 2.2, end: 4.35, voice: 'voice_p2_01', text: 'Kevillyn: "Cadê a porta que tava aqui?"' },
    { start: 4.35, end: 5.78, voice: 'voice_p2_02', text: 'Millon: "Acho que sumiu."' },
    { start: 5.78, end: 7.1, voice: 'voice_p2_03', text: 'Kevillyn: "Millon, olha."' },
    { start: 7.1, end: 12.55, voice: 'voice_p2_04', text: 'Kevillyn: "A porta que tava aqui sumiu, só está nós dois."' },
    { start: 12.55, end: 17.25, voice: 'voice_p2_05', text: 'Millon: "A porta sumiu e acho que não estamos sozinhos."' }
  ],
  'en': [
    { start: 0, end: 2.2, text: '' },
    { start: 2.2, end: 4.35, text: 'Kevillyn: "Where is the door that was right here?"' },
    { start: 4.35, end: 5.78, text: 'Millon: "I think it vanished."' },
    { start: 5.78, end: 7.1, text: 'Kevillyn: "Millon, look."' },
    { start: 7.1, end: 12.55, text: 'Kevillyn: "The door that was here is gone, it’s just the two of us."' },
    { start: 12.55, end: 17.25, text: 'Millon: "The door is gone, and I don’t think we’re alone."' }
  ],
  'es': [
    { start: 0, end: 2.2, text: '' },
    { start: 2.2, end: 4.35, text: 'Kevillyn: "¿Dónde está la puerta que estaba aquí?"' },
    { start: 4.35, end: 5.78, text: 'Millon: "Creo que desapareció."' },
    { start: 5.78, end: 7.1, text: 'Kevillyn: "Millon, mira."' },
    { start: 7.1, end: 12.55, text: 'Kevillyn: "La puerta que estaba aquí desapareció, solo estamos los dos."' },
    { start: 12.55, end: 17.25, text: 'Millon: "La puerta desapareció y creo que no estamos solos."' }
  ]
};

export const PROLOGUE_STREET_CAPTIONS = {
  'pt-BR': [
    { start: 0.15, end: 6.15, voice: 'voice_p1_01', text: 'MILLON: “Kevillyn, olha o rádio… o sinal tá vindo daquele prédio no fim da rua.”' },
    { start: 6.15, end: 13.33, voice: 'voice_p1_02', text: 'KEVILLYN: “Três da manhã e esse chiado não para. Não era pra ter ninguém aí dentro.”' },
    { start: 13.33, end: 19.55, voice: 'voice_p1_03', text: 'MILLON: “Espera… o LED disparou. A entrada do subsolo tá entreaberta ali na frente.”' },
    { start: 19.55, end: 25.1, voice: 'voice_p1_04', text: 'KEVILLYN: “Segura o rádio e fica perto de mim. Vamos só dar uma olhada lá embaixo…”' }
  ],
  'en': [
    { start: 0.15, end: 6.15, text: 'MILLON: “Kevillyn, look at the radio… the signal is coming from that building down the street.”' },
    { start: 6.15, end: 13.33, text: 'KEVILLYN: “Three in the morning and this static won’t stop. Nobody should be inside.”' },
    { start: 13.33, end: 19.55, text: 'MILLON: “Wait… the LED is spiking. The basement door is cracked open right ahead.”' },
    { start: 19.55, end: 25.1, text: 'KEVILLYN: “Keep the radio up and stay close. Let’s just take a quick look downstairs…”' }
  ],
  'es': [
    { start: 0.15, end: 6.15, text: 'MILLON: “Kevillyn, mira la radio… la señal sale de ese edificio al final de la calle.”' },
    { start: 6.15, end: 13.33, text: 'KEVILLYN: “Tres de la mañana y la estática no para. No debería haber nadie adentro.”' },
    { start: 13.33, end: 19.55, text: 'MILLON: “Espera… el LED se disparó. La entrada del sótano está entreabierta ahí delante.”' },
    { start: 19.55, end: 25.1, text: 'KEVILLYN: “Sujeta la radio y quédate cerca. Vamos a echar solo un vistazo abajo…”' }
  ]
};

export const STORY_PROLOGUE = {
  'pt-BR': {
    tag: 'PRÓLOGO • 03H14',
    title: 'O SINAL DO SETOR ZERO',
    slides: [
      { speaker: '', text: 'Um apagão silencioso deixou às escuras o antigo prédio comercial da Setor Zero, abandonado desde 1998. Um rádio chiava atrás da porta do subsolo.' },
      { speaker: 'MILLON', text: '“Kevillyn, espera… você tá ouvindo isso? Parece o mesmo sinal de ontem à noite vindo lá de baixo.”' },
      { speaker: 'KEVILLYN', text: '“Fica perto de mim e não apaga a lanterna. A porta de ferro tá destrancada… deve ter alguém preso lá dentro.”' },
      { speaker: '', text: 'A porta pesada bateu sozinha atrás deles. As lâmpadas piscaram com um estrondo grave — e o chão cedeu em silêncio absoluto.' },
      { speaker: 'KEVILLYN', text: '“Millon?! Cadê a escada?! Essa sala amarela… não tem saída nenhuma.”' },
      { speaker: 'MILLON', text: '“Respira fundo. Tem um zumbido vindo daquele corredor… e eu ouvi alguma coisa andar ali.”' }
    ],
    skip: 'Pular',
    next: 'Continuar',
    start: 'Entrar'
  },
  'en': {
    tag: 'PROLOGUE • 03:14 AM',
    title: 'THE SECTOR ZERO SIGNAL',
    slides: [
      { speaker: '', text: 'A silent blackout swallowed the old Sector Zero building, abandoned since 1998. A faint radio looped behind the basement door.' },
      { speaker: 'MILLON', text: '“Kevillyn, wait… do you hear that? It’s the exact same signal coming from downstairs.”' },
      { speaker: 'KEVILLYN', text: '“Stay close and keep your flashlight on. The iron door is unlocked… maybe someone is trapped down there.”' },
      { speaker: '', text: 'The heavy door slammed shut behind them. Fluorescent bulbs flashed with a deep boom — and the floor gave way in silence.' },
      { speaker: 'KEVILLYN', text: '“Millon?! Where are the stairs?! This yellow room… there’s no way out.”' },
      { speaker: 'MILLON', text: '“Breathe. That hum goes deeper down the hall… and I just heard something moving.”' }
    ],
    skip: 'Skip',
    next: 'Continue',
    start: 'Enter'
  },
  'es': {
    tag: 'PRÓLOGO • 03:14',
    title: 'LA SEÑAL DEL SECTOR CERO',
    slides: [
      { speaker: '', text: 'Un apagón dejó a oscuras el antiguo edificio Sector Cero, cerrado desde 1998. Una radio repetía una señal tras la puerta del sótano.' },
      { speaker: 'MILLON', text: '“Kevillyn, espera… ¿oyes eso? Es la misma señal de anoche saliendo de allá abajo.”' },
      { speaker: 'KEVILLYN', text: '“Quédate cerca y no apagues la linterna. La puerta está abierta… quizá alguien quedó atrapado.”' },
      { speaker: '', text: 'La puerta se cerró de golpe detrás de ellos. Las luces parpadearon con un estruendo — y el suelo cedió sin ruido.' },
      { speaker: 'KEVILLYN', text: '“¿Millon? ¿Dónde está la escalera? Esta sala amarilla no tiene salida.”' },
      { speaker: 'MILLON', text: '“Respira. El zumbido sigue por ese pasillo… y algo acaba de moverse.”' }
    ],
    skip: 'Saltar',
    next: 'Continuar',
    start: 'Entrar'
  }
};

export const CHAPTER_CARDS = {
  1: {
    'pt-BR': { chapter: 'ESTÁGIO 1', title: 'A Queda', text: 'Kevillyn e Millon acordam sobre o carpete úmido. Nas prateleiras e baús há 5 chaves e 5 códigos deixados por quem caiu antes.' },
    'en': { chapter: 'STAGE 1', title: 'The Fall', text: 'Kevillyn and Millon wake on damp carpet. Shelves and chests hold 5 keys and 5 codes left by those who fell before.' },
    'es': { chapter: 'FASE 1', title: 'La Caída', text: 'Kevillyn y Millon despiertan en la alfombra húmeda. En estantes y baúles hay 5 llaves y 5 códigos.' }
  },
  2: {
    'pt-BR': { chapter: 'ESTÁGIO 2', title: 'Turno Interrompido', text: 'Millon: “A saída deu direto em outro escritório… os crachás e as xícaras ainda estão nas mesas. A gente não voltou pra rua.”' },
    'en': { chapter: 'STAGE 2', title: 'Interrupted Shift', text: 'Millon: “That door led into another office… badges and mugs are still on the desks. We’re not back outside.”' },
    'es': { chapter: 'FASE 2', title: 'Turno Interrumpido', text: 'Millon: “La puerta nos trajo a otra oficina… las credenciales siguen sobre las mesas.”' }
  },
  3: {
    'pt-BR': { chapter: 'ESTÁGIO 3', title: 'Contenção Rompida', text: 'Kevillyn: “Cuidado, a água tá subindo! Cada passo aqui ecoa longe demais… mantém a lanterna baixa.”' },
    'en': { chapter: 'STAGE 3', title: 'Breached Containment', text: 'Kevillyn: “Watch out, water’s rising! Every step echoes way too far down here… stay low.”' },
    'es': { chapter: 'FASE 3', title: 'Contención Rota', text: 'Kevillyn: “Cuidado, el agua está subiendo. Cada paso resuena demasiado lejos.”' }
  },
  4: {
    'pt-BR': { chapter: 'ESTÁGIO 4', title: 'A Ecoante', text: 'Millon: “Azulejo azul por todo lado. O ar é pesado e qualquer barulho volta dobrado.”' },
    'en': { chapter: 'STAGE 4', title: 'The Echoing One', text: 'Millon: “Aqua tiles in every direction. The air is thick and every sound comes right back.”' },
    'es': { chapter: 'FASE 4', title: 'La Ecoica', text: 'Millon: “Azulejos por todas partes. Cualquier ruido regresa duplicado.”' }
  },
  5: {
    'pt-BR': { chapter: 'ESTÁGIO 5', title: 'Abrigos Baixos', text: 'Kevillyn: “Olha aqueles buracos baixos perto do chão. Agacha e entra — as coisas grandes não conseguem passar.”' },
    'en': { chapter: 'STAGE 5', title: 'Low Shelters', text: 'Kevillyn: “Look at those low gaps near the floor. Crouch inside — the tall ones can’t follow.”' },
    'es': { chapter: 'FASE 5', title: 'Refugios Bajos', text: 'Kevillyn: “Mira esos huecos bajos en la pared. Agáchate: los altos no caben.”' }
  },
  6: {
    'pt-BR': { chapter: 'ESTÁGIO 6', title: 'O Ouvinte', text: 'Millon: “Shhh… não assovia nem fala perto dele. Ele não enxerga nada — só ouve o microfone e os nossos passos.”' },
    'en': { chapter: 'STAGE 6', title: 'The Listener', text: 'Millon: “Shhh… don’t whistle or talk near it. It is completely blind — it only hears your microphone and footsteps.”' },
    'es': { chapter: 'FASE 6', title: 'El Oyente', text: 'Millon: “Shhh… no silbes ni hables cerca. Es completamente ciego: solo oye el micrófono y tus pasos.”' }
  },
  7: {
    'pt-BR': { chapter: 'ESTÁGIO 7', title: 'Projeto Setor Zero', text: 'Kevillyn: “As placas dizem 1998. O rádio que nos trouxe até aqui não pedia socorro, Millon… era uma armadilha.”' },
    'en': { chapter: 'STAGE 7', title: 'Project Sector Zero', text: 'Kevillyn: “The plaques say 1998. That radio signal wasn’t a distress call, Millon… it was bait.”' },
    'es': { chapter: 'FASE 7', title: 'Proyecto Sector Cero', text: 'Kevillyn: “Las placas son de 1998. La radio no pedía ayuda, Millon… era una trampa.”' }
  },
  8: {
    'pt-BR': { chapter: 'ESTÁGIO 8', title: 'A Última Comporta', text: 'Millon: “Ali tá a comporta da superfície! Energia, chaves e códigos — aguenta firme, Kevillyn, a gente vai sair daqui!”' },
    'en': { chapter: 'STAGE 8', title: 'The Final Bulkhead', text: 'Millon: “There’s the surface bulkhead! Power, keys and codes — hang on, Kevillyn, we’re getting out!”' },
    'es': { chapter: 'FASE 8', title: 'La Última Compuerta', text: 'Millon: “¡Ahí está la compuerta de salida! Aguanta, Kevillyn, vamos a salir.”' }
  },
  9: {
    'pt-BR': { chapter: 'MODO INFINITO', title: 'Corredores Sem Fim', text: 'Um andar desconhecido que muda a cada tentativa — sem mapas e sem registros.' },
    'en': { chapter: 'INFINITE MODE', title: 'Endless Halls', text: 'An uncharted floor that reshapes on every descent — no maps, no records.' },
    'es': { chapter: 'MODO INFINITO', title: 'Pasillos Sin Fin', text: 'Un piso desconocido que cambia en cada intento.' }
  }
};

export const STORY_EPILOGUE = {
  'pt-BR': {
    tag: 'EPÍLOGO • AMANHECER',
    title: 'DO OUTRO LADO DA COMPORTA',
    slides: [
      { speaker: '', text: 'A comporta industrial abriu com um rangido pesado. O ar frio da madrugada finalmente tocou o rosto de Kevillyn e Millon.' },
      { speaker: 'KEVILLYN', text: '“Acabou… a gente tá na rua de novo. Eu achei que nunca mais ia ver o céu.”' },
      { speaker: 'MILLON', text: '“Não olha pra trás. Vamo sair daqui antes que essa porta abra outra vez.”' },
      { speaker: '', text: 'Três passos depois, o rádio no bolso estalou baixo — trazendo um zumbido amarelo e um assovio vindo do subsolo recém-lacrado.' }
    ],
    btn: 'Ver Placar'
  },
  'en': {
    tag: 'EPILOGUE • DAWN',
    title: 'BEYOND THE BULKHEAD',
    slides: [
      { speaker: '', text: 'The heavy bulkhead groaned open. Cold night air finally reached Kevillyn and Millon.' },
      { speaker: 'KEVILLYN', text: '“It’s over… we’re back on the street. I thought we’d never see the sky again.”' },
      { speaker: 'MILLON', text: '“Don’t look back. Let’s leave before that door opens again.”' },
      { speaker: '', text: 'Three steps away, the pocket radio crackled once — carrying a faint yellow hum and a whistle from beneath the sealed floor.' }
    ],
    btn: 'View Leaderboard'
  },
  'es': {
    tag: 'EPÍLOGO • AMANECER',
    title: 'AL OTRO LADO DE LA COMPUERTA',
    slides: [
      { speaker: '', text: 'La compuerta se abrió con un crujido pesado. El aire frío de la madrugada alcanzó por fin a Kevillyn y Millon.' },
      { speaker: 'KEVILLYN', text: '“Se acabó… volvimos a la calle. Creí que no volveríamos a ver el cielo.”' },
      { speaker: 'MILLON', text: '“No mires atrás. Vámonos antes de que esa puerta vuelva a abrirse.”' },
      { speaker: '', text: 'Tres pasos después, la radio crujió con un zumbido lejano y un silbido bajo el suelo sellado.' }
    ],
    btn: 'Ver Clasificación'
  }
};

export const STAGE_LORE_DOCS = {
  1: {
    id: 'lore_st1_fall',
    stage: 1,
    title: 'Bilhete #01 — A Queda',
    body: 'DE: KEVILLYN\n\n"Se alguém achar isso: a gente desceu às 03h14 seguindo o sinal do rádio. A porta de ferro trancou sozinha e caímos neste andar amarelo.\n\nMillon contou cinco chaves e cinco fragmentos de código nas prateleiras e baús. Não fique parado quando o zumbido aumentar."'
  },
  2: {
    id: 'lore_st2_office',
    stage: 2,
    title: 'Bilhete #02 — Turno Interrompido',
    body: 'MEMORANDO — SETOR ZERO (1998)\n\nOrdem de evacuação às 02h40. As xícaras ainda estão cheias nas mesas e os computadores desligaram ao mesmo tempo.\n\n"Kevillyn, olha os baús do corredor leste — deixaram códigos anotados lá." — Millon'
  },
  3: {
    id: 'lore_st3_flood',
    stage: 3,
    title: 'Bilhete #03 — Contenção Rompida',
    body: 'DIÁRIO DE DRENAGEM — NÍVEL -2\n\nAs comportas inferiores romperam durante o teste acústico. A água reflete a luz e leva o som dos passos muito mais longe.\n\n"Fica perto da parede e anda devagar, Millon. Eu ouvi algo chapinhar atrás da gente." — Kevillyn'
  },
  4: {
    id: 'lore_st4_pools',
    stage: 4,
    title: 'Bilhete #04 — A Ecoante',
    body: 'REGISTRO DE CAMPO — SALA DOS AZULEJOS\n\nNão existe céu por trás das claraboias. O eco devolve cada sussurro três segundos depois.\n\n"Se você ouvir um assovio que não fui eu, não responde." — Millon'
  },
  5: {
    id: 'lore_st5_shelters',
    stage: 5,
    title: 'Bilhete #05 — Abrigos Baixos',
    body: 'MARCAÇÃO NA PAREDE DO DEPÓSITO\n\n"Millon, eles não passam pelos vãos baixos! Agacha [C], apaga a lanterna [F] e segura o fôlego até os passos sumirem." — Kevillyn'
  },
  6: {
    id: 'lore_st6_listener',
    stage: 6,
    title: 'Bilhete #06 — O Ouvinte',
    body: 'TRANSCRIÇÃO DE RÁDIO — TÚNEL SUL\n\n"A criatura cinza não tem olhos. Ela caça pelo som. Fique mudo quando ela chegar perto — ou assovie [G] para atraí-la para o outro lado e correr agachado." — Millon'
  },
  7: {
    id: 'lore_st7_lab',
    stage: 7,
    title: 'Bilhete #07 — Projeto Setor Zero',
    body: 'ARQUIVO CONFIDENCIAL — 14/10/1998\n\nO projeto usou frequências baixas para expandir o subsolo do prédio. A fenda fugiu do controle.\n\n"O sinal de rádio nunca foi pedido de socorro, Kevillyn… era a sala chamando gente nova." — Millon'
  },
  8: {
    id: 'lore_st8_final',
    stage: 8,
    title: 'Bilhete #08 — A Última Comporta',
    body: 'ORDEM DE SELAMENTO FINAL\n\nReligue o disjuntor, reúna as 5 chaves e os 5 códigos para abrir a comporta principal.\n\n"Corre, Millon! Não olha pra trás!" — Kevillyn'
  }
};

export function getPartnerReaction(playerGender, kind) {
  const isF = playerGender === 'female';
  const partner = isF ? 'Millon' : 'Kevillyn';
  const bank = {
    stageStart: isF
      ? `${partner}: “Fica perto, Kevillyn. Não faz barulho — eles só ouvem a gente.”`
      : `${partner}: “Cuidado, Millon. Mantém a lanterna firme e anda agachado se ouvir passos.”`,
    key: isF
      ? `${partner}: “Boa, Kevillyn! Mais uma chave. Guarda ela!”`
      : `${partner}: “Isso, Millon! Achou uma chave — faltam menos agora.”`,
    code: isF
      ? `${partner}: “Anota esse código, Kevillyn. Vai destravar a porta.”`
      : `${partner}: “Pegou o código! Vamos completar os cinco.”`,
    hide: isF
      ? `${partner}: “Shhh… fica agachada aqui, ele não entra nesse vão.”`
      : `${partner}: “Silêncio, Millon… segura a respiração.”`,
    monster: isF
      ? `${partner}: “Kevillyn, apaga a luz! Tem alguma coisa vindo!”`
      : `${partner}: “Millon, corre! Ele ouviu a gente!”`,
    whistle: isF
      ? `${partner}: “Cuidado assoviando assim — isso chama ele pra cá!”`
      : `${partner}: “Boa distração, só sai desse corredor agora!”`,
    chest: isF
      ? `${partner}: “Olha o que tava guardado dentro desse baú.”`
      : `${partner}: “Achou coisa boa aí dentro!”`
  };
  return bank[kind] || '';
}
