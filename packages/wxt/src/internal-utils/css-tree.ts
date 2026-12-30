import { ident } from 'css-tree/utils';

// Keep this entry small. WXT bundles these helpers into the published package
// so extensions don't have to install CSS-tree and its syntax data.
export {
  consumeEscaped,
  consumeName,
  findWhiteSpaceEnd,
  findWhiteSpaceStart,
  isIdentifierStart,
  isName,
  isNewline,
} from 'css-tree/tokenizer';
export const decodeIdentifier = ident.decode;
