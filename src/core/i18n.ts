/**
 * Interface words for the main counter screens. English is the fallback for every key.
 * Amounts, receipt text and the manual stay in the shop's own words; this only translates chrome.
 */

export type Lang = 'en' | 'fr' | 'es' | 'de' | 'pt';

export const LANGUAGES: readonly { code: Lang; label: string }[] = [
  { code: 'en', label: 'English' },
  { code: 'fr', label: 'Français' },
  { code: 'es', label: 'Español' },
  { code: 'de', label: 'Deutsch' },
  { code: 'pt', label: 'Português' },
];

type Dict = Record<string, string>;

const EN: Dict = {
  till: 'Till',
  cart: 'Cart',
  emptyCart: 'Nothing in the cart yet',
  total: 'Total',
  charge: 'Charge',
  clear: 'Clear',
  search: 'Find an item',
  all: 'All',
  pay: 'Take payment',
  cash: 'Cash',
  card: 'Card',
  change: 'Change due',
  tendered: 'Cash given',
  paid: 'Paid',
  cancel: 'Cancel',
  save: 'Save',
  close: 'Close',
  receipt: 'Receipt',
  print: 'Print',
  table: 'Table',
  note: 'Note',
  kitchen: 'Kitchen ticket',
  discount: 'Discount',
  settings: 'Settings',
  history: 'History',
  sales: 'Sales',
  refunds: 'Refunds',
  items: 'Items',
  today: 'Today',
  target: 'Daily target',
  openCash: 'Open cash',
  payIn: 'Pay in',
  payOut: 'Pay out',
  language: 'Language',
  backup: 'Backup',
  undo: 'Undo',
  addNote: 'Add a note',
  orderNote: 'Order note',
  noSale: 'No sale',
  africa: 'Africa',
};

const FR: Dict = {
  till: 'Caisse', cart: 'Panier', emptyCart: 'Le panier est vide', total: 'Total', charge: 'Encaisser',
  clear: 'Vider', search: 'Trouver un article', all: 'Tout', pay: 'Paiement', cash: 'Espèces',
  card: 'Carte', change: 'Monnaie à rendre', tendered: 'Espèces reçues', paid: 'Payé', cancel: 'Annuler',
  save: 'Enregistrer', close: 'Fermer', receipt: 'Reçu', print: 'Imprimer', table: 'Table', note: 'Note',
  kitchen: 'Ticket cuisine', discount: 'Remise', settings: 'Réglages', history: 'Historique', sales: 'Ventes',
  refunds: 'Remboursements', items: 'Articles', today: "Aujourd'hui", target: 'Objectif du jour',
  openCash: 'Fond de caisse', payIn: 'Entrée', payOut: 'Sortie', language: 'Langue', backup: 'Sauvegarde',
  undo: 'Annuler', addNote: 'Ajouter une note', orderNote: 'Note de commande', noSale: 'Sans vente',
  africa: 'Afrique',
};

const ES: Dict = {
  till: 'Caja', cart: 'Carrito', emptyCart: 'El carrito está vacío', total: 'Total', charge: 'Cobrar',
  clear: 'Vaciar', search: 'Buscar un artículo', all: 'Todo', pay: 'Cobrar', cash: 'Efectivo', card: 'Tarjeta',
  change: 'Cambio', tendered: 'Efectivo recibido', paid: 'Pagado', cancel: 'Cancelar', save: 'Guardar',
  close: 'Cerrar', receipt: 'Recibo', print: 'Imprimir', table: 'Mesa', note: 'Nota', kitchen: 'Ticket de cocina',
  discount: 'Descuento', settings: 'Ajustes', history: 'Historial', sales: 'Ventas', refunds: 'Reembolsos',
  items: 'Artículos', today: 'Hoy', target: 'Meta del día', openCash: 'Fondo inicial', payIn: 'Entrada',
  payOut: 'Salida', language: 'Idioma', backup: 'Copia', undo: 'Deshacer', addNote: 'Añadir nota',
  orderNote: 'Nota del pedido', noSale: 'Sin venta', africa: 'África',
};

const DE: Dict = {
  till: 'Kasse', cart: 'Warenkorb', emptyCart: 'Der Warenkorb ist leer', total: 'Summe', charge: 'Kassieren',
  clear: 'Leeren', search: 'Artikel suchen', all: 'Alle', pay: 'Zahlung', cash: 'Bar', card: 'Karte',
  change: 'Rückgeld', tendered: 'Gegeben', paid: 'Bezahlt', cancel: 'Abbrechen', save: 'Speichern',
  close: 'Schließen', receipt: 'Beleg', print: 'Drucken', table: 'Tisch', note: 'Notiz', kitchen: 'Küchenbon',
  discount: 'Rabatt', settings: 'Einstellungen', history: 'Verlauf', sales: 'Verkäufe', refunds: 'Erstattungen',
  items: 'Artikel', today: 'Heute', target: 'Tagesziel', openCash: 'Wechselgeld', payIn: 'Einlage',
  payOut: 'Entnahme', language: 'Sprache', backup: 'Sicherung', undo: 'Zurück', addNote: 'Notiz hinzufügen',
  orderNote: 'Bestellnotiz', noSale: 'Kein Verkauf', africa: 'Afrika',
};

const PT: Dict = {
  till: 'Caixa', cart: 'Carrinho', emptyCart: 'O carrinho está vazio', total: 'Total', charge: 'Cobrar',
  clear: 'Limpar', search: 'Procurar artigo', all: 'Tudo', pay: 'Pagamento', cash: 'Dinheiro', card: 'Cartão',
  change: 'Troco', tendered: 'Dinheiro recebido', paid: 'Pago', cancel: 'Cancelar', save: 'Guardar',
  close: 'Fechar', receipt: 'Recibo', print: 'Imprimir', table: 'Mesa', note: 'Nota', kitchen: 'Talão cozinha',
  discount: 'Desconto', settings: 'Definições', history: 'Histórico', sales: 'Vendas', refunds: 'Reembolsos',
  items: 'Artigos', today: 'Hoje', target: 'Meta do dia', openCash: 'Fundo de caixa', payIn: 'Entrada',
  payOut: 'Saída', language: 'Idioma', backup: 'Cópia', undo: 'Anular', addNote: 'Adicionar nota',
  orderNote: 'Nota do pedido', noSale: 'Sem venda', africa: 'África',
};

const DICTS: Record<Lang, Dict> = { en: EN, fr: FR, es: ES, de: DE, pt: PT };

export function t(lang: Lang, key: string): string {
  return DICTS[lang]?.[key] ?? EN[key] ?? key;
}
