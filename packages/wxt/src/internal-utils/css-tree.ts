import { ident } from 'css-tree/utils';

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
