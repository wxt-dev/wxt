import parse from 'css-tree/parser';
import {
  Comment,
  Colon,
  Function as FunctionToken,
  Ident,
  LeftCurlyBracket,
  LeftParenthesis,
  LeftSquareBracket,
  RightCurlyBracket,
  RightParenthesis,
  RightSquareBracket,
  Semicolon,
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
  LeftCurlyBracket,
  LeftParenthesis,
  LeftSquareBracket,
  parse,
  RightCurlyBracket,
  RightParenthesis,
  RightSquareBracket,
  Semicolon,
  tokenize,
  walk,
  WhiteSpace,
};
export const decodeIdentifier = ident.decode;
export const encodeIdentifier = ident.encode;
