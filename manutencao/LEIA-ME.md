# Modo "em implementação"

Publica só a página `index.html` desta pasta para qualquer endereço do site (portal e admin).

Tirar do ar (a partir da raiz do projeto):

    cd manutencao
    firebase.cmd deploy --only hosting --project rede-de-atendimento-saude

Voltar o portal (a partir da raiz do projeto):

    firebase.cmd deploy --only hosting --project rede-de-atendimento-saude

O Firestore, as regras e os robôs não são afetados.
