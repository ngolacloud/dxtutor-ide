# Programar a dois com o PairCode

O PairCode liga dois dxtutor IDE ao mesmo projecto. Quem abre a sessão é o **anfitrião**: o código, o git e o terminal são os da máquina dele.

## Abrir uma sessão

1. Abre o projecto e escolhe **Par › PairCode: abrir uma sessão…** (<kbd>Ctrl</kbd> <kbd>Alt</kbd> <kbd>P</kbd>).
2. Copia o token, que começa por `dxp_`, e envia-o à outra pessoa por um canal seguro.
3. Do outro lado, ela escolhe **Par › PairCode: entrar com um token…** e cola-o.

::: warning O token é uma palavra-passe
Quem o tiver entra no teu projecto e, quando conduz, usa o teu terminal. Partilha-o só com quem confias e termina a sessão no fim.
:::

## Quem faz o quê

| Papel | O que pode fazer |
|---|---|
| **Quem conduz** | Escreve no editor e no terminal partilhado |
| **Quem navega** | Segue o ficheiro, a posição e o cursor de quem conduz, só para leitura |

- Quem navega pede o comando em **PairCode: pedir o controlo**; quem conduz aceita ou recusa.
- Quem conduz também o pode dar em **PairCode: dar o controlo**.
- O anfitrião pode retomá-lo sempre.

As edições do convidado gravam-se no disco do anfitrião. A pasta que o convidado tinha aberta volta quando ele sai.

## Videochamada

Abre ao ligar, numa janela pequena que podes arrastar, com botões para o microfone, a câmara, o controlo e sair. No macOS, o sistema pede autorização na primeira vez.

Na maioria das distribuições Linux, a chamada passa pelo canal do próprio PairCode e a janela mostra **relay**: gasta mais rede e tem menos qualidade.

## A rede

As duas máquinas têm de se ver: na mesma rede, ou numa VPN como o Tailscale ou o WireGuard. Pela internet sem VPN, o anfitrião abre a porta TCP 47821 no router e o convidado preenche o campo **via** com `endereço:porta`. Não há um servidor intermédio público.

O tráfego vai cifrado com uma chave criada para a sessão e que viaja no token. Só entra um convidado de cada vez.
