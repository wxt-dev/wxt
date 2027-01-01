import parse from 'css-tree/parser';
import {
  Comment,
  Colon,
  Function as FunctionToken,
  Ident,
  LeftParenthesis,
  RightParenthesis,
  tokenize,
  WhiteSpace,
} from 'css-tree/tokenizer';
import { ident } from 'css-tree/utils';
import walk from 'css-tree/walker';

export {
  Comment,
  Colon,
  FunctionToken,
  Ident,
  LeftParenthesis,
  parse,
  RightParenthesis,
  tokenize,
  walk,
  WhiteSpace,
};
export const decodeIdentifier = ident.decode;
export const encodeIdentifier = ident.encode;
