# Check a receipt

**Is this the sale in my books?** On the device with the original sale, open **More → Check a receipt**.
Paste the whole `SLIP1|…` line and press **check receipt**, or scan the receipt proof with **camera**
where supported. The payment QR asks for money; don't pay it again. A customer receipt link is not
the proof text. To show a saved proof, choose the sale in the same panel.

| Result | Next step |
|---|---|
| Matches | The sale ID, address and amount agree with a local invoice. Check **Books** for status, manual confirmation and prior refunds. Check the receiving wallet before returning money. |
| Well formed, no match | Check the original till and browser profile. A different phone may have different books. This result alone doesn't mean fraud. |
| Unreadable | Ask for the complete proof text. If the camera fails, paste instead. Don't alter the amount to make it match. |

The proof is unsigned. A match doesn't identify the customer or prove money moved. Keep the code private.
[Refunds](REFUNDS.md) · [Glossary](GLOSSARY.md)

## Proof photos for maintainers

The review instrument is `scripts/shots-matrix.mjs`. It photographs the till, an empty counter, the pay screen, Money in, Books, Setup, Learn, the parts page, and the customer window. Phone, tablet, and laptop. Dark and light.

Frames land in `docs/shots/matrix/`, which is not committed. Run it against a local preview, never a tailnet address:

```bash
npx vite preview --host ::1 --port 4181 --strictPort
node scripts/shots-matrix.mjs "http://[::1]:4181/"
```

A customer frame is a simulated amount posted on the same device. The word simulated is in the label. It is not a sale.

The parts page is `?parts=1`. It is not in the shop navigation, and it is not the dev gallery.

A 320px-wide phone must show one item and Charge, with no sideways scroll. Amount keys are 64px. The torn edge is only on the printed receipt, which is a separate black-on-white page. High contrast stays black with white words. It does not turn the page white.
