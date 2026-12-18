#!/usr/bin/env python3
"""Refresh public-only bibliography from Open Library. Run from this folder or anywhere.
Usage: python enrich.py [--csv export.csv] [--force]
Does not upload files, send reading history, ratings, notes or timestamps to providers.
"""
import argparse, csv, json, re, time, unicodedata, urllib.request, urllib.parse, pathlib, concurrent.futures, threading, datetime, sys, hashlib
HERE=pathlib.Path(__file__).resolve().parent
DB=HERE/'catalog.json'; OUT=HERE/'metadata.json'
FIELDS='key,title,author_name,author_key,subject,subject_people,subject_places,subject_times,first_publish_year,cover_i,edition_count,number_of_pages_median,ratings_average,ratings_count,isbn,language,publisher'
def norm(s):return ''.join(c for c in unicodedata.normalize('NFKD',str(s or '').replace('&',' and ')).lower() if c.isalnum() and not unicodedata.combining(c))
def tokens(s):return set(re.findall(r'\w+',unicodedata.normalize('NFKD',str(s)).lower()))
def isbn(s):
 s=re.sub(r'[^0-9X]','',str(s or '').upper())
 if re.fullmatch(r'97[89]\d{10}',s) and sum(int(v)*(1 if i%2==0 else 3) for i,v in enumerate(s))%10==0:return s
 if re.fullmatch(r'\d{9}[0-9X]',s) and sum((10-i)*(10 if v=='X' else int(v)) for i,v in enumerate(s))%11==0:return s
 return ''
def match(book,title,authors):
 t=norm(book['title']); other=norm(title); a=norm(book['author'])
 if not (t==other or (min(len(t),len(other))>=8 and (t in other or other in t))):return False
 return any(norm(x) and (norm(x) in a or a in norm(x)) for x in authors) or any({t for t in tokens(book['author']) if len(t)>2} & {t for t in tokens(x) if len(t)>2} for x in authors)
lock=threading.Lock(); last=0.
def get(path,params=None):
 global last
 url='https://openlibrary.org'+path+('?' + urllib.parse.urlencode(params) if params else '')
 with lock:
  wait=max(0, last+0.45-time.monotonic());time.sleep(wait);last=time.monotonic()
 try:
  req=urllib.request.Request(url,headers={'User-Agent':'AlbertoLibraryCatalog/2.0 (personal bibliographic refresh)','Accept':'application/json'})
  with urllib.request.urlopen(req,timeout=16) as r:return json.load(r)
 except Exception as e:print('request failed',path,str(e)[:130],file=sys.stderr);return {}
def parallel(fn, items):
 with concurrent.futures.ThreadPoolExecutor(max_workers=5) as executor:return list(executor.map(fn,items))
def chunks(items,n):return [items[i:i+n] for i in range(0,len(items),n)]
def ds(value):
 if isinstance(value,list):return value
 return []
DATE=r'(?:\d{4}/\d{1,2}(?:/\d{1,2})?|\d{4}-\d{2}(?:-\d{2})?)'
def clean_date(v):
 if not re.fullmatch(DATE,str(v or '').strip()):return ''
 parts=[int(x) for x in re.split('[-/]',v.strip())]
 try:
  datetime.date(parts[0],parts[1],parts[2] if len(parts)==3 else 1)
 except ValueError:return ''
 return '-'.join(str(x).zfill(4 if i==0 else 2) for i,x in enumerate(parts))
def periods(value,last):
 result=[]
 for segment in re.split(r'[,;\n]+',value or ''):
  segment=segment.strip()
  m=re.fullmatch(r'('+DATE+r')(?:\s*[-–—]\s*('+DATE+r'))?',segment)
  if not m:
   if segment:print('Unparsed reading date segment:',segment,file=sys.stderr)
   continue
  first=clean_date(m[1]);end=clean_date(m[2]) if m[2] else first
  if not end or (m[2] and not first):continue
  if m[2] and first>end:print('Reversed reading date range:',segment,file=sys.stderr);continue
  result.append({'start':first if m[2] else None,'end':end})
 last=clean_date(last)
 if last and not any(x['end']==last for x in result):result.append({'start':None,'end':last})
 return sorted({(x['start'],x['end']):x for x in result}.values(),key=lambda x:(x['end'],x['start'] or ''))
def import_csv(path, old):
 with open(path,encoding='utf-8-sig',newline='') as f:rows=list(csv.DictReader(f))
 if not rows or not any(norm(k)=='title' for k in rows[0]):raise ValueError('Expected StoryGraph export with Title header')
 map_id={(norm(x['title']),norm(x['author'])):x for x in old if x['source']=='StoryGraph export'}
 by_isbn={isbn(x['isbn']):x for x in old if isbn(x['isbn']) and x['source']=='StoryGraph export'}
 output={}
 statusmap={'read':'read','currentlyreading':'currently-reading','toread':'to-read','didnotfinish':'did-not-finish','dnf':'did-not-finish'}
 priority={'read':4,'currently-reading':3,'did-not-finish':2,'to-read':1,'unspecified':0}
 traits={'plotDriven':'Character- or Plot-Driven?','characterDevelopment':'Strong Character Development?','loveableCharacters':'Loveable Characters?','diverseCharacters':'Diverse Characters?','flawedCharacters':'Flawed Characters?'}
 for row in rows:
  r={norm(k):v for k,v in row.items() if k}
  def val(*names):
   return next((str(r.get(norm(n),'')).strip() for n in names if r.get(norm(n))), '')
  title=val('Title');author=val('Authors','Author') or 'Author not recorded'
  if not title:continue
  rawisbn=val('ISBN/UID','ISBN','ISBN13','ISBN-13');key=(norm(title),norm(author))
  candidate=by_isbn.get(isbn(rawisbn));prev=map_id.get(key) or (candidate if candidate and match(candidate,title,[author]) else None) or {}
  status=statusmap.get(norm(val('Read Status','Status')),'unspecified')
  try:rating=float(val('Star Rating','Rating'));rating=rating if 0<=rating<=5 else None
  except ValueError:rating=None
  try:count=max(0,int(val('Read Count')))
  except ValueError:count=None
  pp=periods(val('Dates Read'),val('Last Date Read','Date Read','Last Read'))
  dates=sorted({x['end'] for x in pp})
  owned=norm(val('Owned?','Owned')) in ('yes','true','1');format=val('Format');contrib=val('Contributors')
  edition={'isbn':rawisbn,'format':format,'owned':owned,'status':status,'readCount':count}
  if contrib:edition['contributors']=contrib
  b={'id':prev.get('id') or 'sg-'+__import__('hashlib').sha256(('|'.join(key)).encode()).hexdigest()[:15],'title':title,'author':author,'status':status,'owned':owned,'rating':rating,'added':clean_date(val('Date Added','Added')),'last':dates[-1] if dates else '', 'readDates':dates,'readingPeriods':pp,'readCount':count,'moods':val('Moods'),'pace':val('Pace'),'format':format,'isbn':rawisbn,'editions':1,'editionRecords':[edition],'contributors':[contrib] if contrib else [],'readingTraits':{k:val(v) for k,v in traits.items() if val(v)},'genre':prev.get('genre','Unclassified'),'reason':prev.get('reason',''),'source':'StoryGraph export','snapshotDate':datetime.date.today().isoformat()}
  if key not in output:output[key]=b;continue
  existing=output[key]
  # Prefer the more informative status, then the previously matched edition for stable metadata.
  choose=priority[b['status']]>priority[existing['status']] or (b['status']==existing['status'] and b['isbn']==prev.get('isbn') and existing['isbn']!=prev.get('isbn'))
  primary,other=(b,existing) if choose else (existing,b)
  primary['editions']=existing['editions']+1;primary['owned']=existing['owned'] or b['owned']
  primary['editionRecords']=existing['editionRecords']+b['editionRecords']
  primary['contributors']=list(dict.fromkeys(existing['contributors']+b['contributors']))
  primary['readDates']=sorted(set(existing['readDates']+b['readDates']))
  primary['last']=max(existing['last'],b['last'])
  primary['readingPeriods']=sorted({(x['start'],x['end']):x for x in existing['readingPeriods']+b['readingPeriods']}.values(),key=lambda x:(x['end'],x['start'] or ''))
  counts=[e['readCount'] for e in primary['editionRecords'] if e['readCount'] is not None]
  primary['readCount']=sum(counts) if counts else None
  primary['readingTraits']={**other['readingTraits'],**primary['readingTraits']}
  if primary['rating'] is None:primary['rating']=other['rating']
  for field in ('moods','pace'):
   if not primary[field]:primary[field]=other[field]
  output[key]=primary
 catalog=list(output.values())+[b for b in old if b['source']!='StoryGraph export' and (norm(b['title']),norm(b['author'])) not in output]
 if len({x['id'] for x in catalog})!=len(catalog):raise ValueError('Duplicate stable IDs; review edition matches before publishing')
 DB.write_text(json.dumps(catalog,ensure_ascii=False,separators=(',',':')),encoding='utf-8')
 # Quarter-specific resource URLs avoid stale client/CDN script and data combinations.
 index=HERE/'index.html'
 if index.exists():
  version=datetime.date.today().strftime('%Y%m%d')+'-'+hashlib.sha256(DB.read_bytes()).hexdigest()[:10]
  page=index.read_text(encoding='utf-8')
  page=re.sub(r'src="app\.js(?:\?v=[^"]*)?"',f'src="app.js?v={version}"',page)
  index.write_text(page,encoding='utf-8')
 print('Imported',len(rows),'edition rows into',len(output),'title/author records; retained',len(catalog)-len(output),'editorial suggestions')
 return catalog
def txt(v):
 return v.get('value','') if isinstance(v,dict) else v if isinstance(v,str) else ''
def enrich(catalog,force=False):
 previous=json.loads(OUT.read_text()) if OUT.exists() else {}
 supplemental=json.loads((HERE/'supplemental.json').read_text()) if (HERE/'supplemental.json').exists() else {}
 meta={} if force else previous.get('books',{}); authors={} if force else previous.get('authors',{})
 active=[b for b in catalog if force or b['id'] not in meta or not meta[b['id']].get('work')]
 numbers=list(dict.fromkeys(isbn(b['isbn']) for b in active if isbn(b['isbn'])))
 print('Looking up',len(active),'titles,',len(numbers),'valid ISBNs',flush=True)
 def works_batch(group):
  d=get('/search.json',{'q':' OR '.join('isbn:'+x for x in group),'fields':FIELDS,'limit':min(100,len(group)*4)})
  return ds(d.get('docs'))
 works=[w for group in parallel(works_batch,chunks(numbers,9)) for w in group]
 def editions_batch(group):
  return get('/api/books',{'bibkeys':','.join('ISBN:'+x for x in group),'jscmd':'data','format':'json'})
 editions={k:v for group in parallel(editions_batch,chunks(numbers,9)) for k,v in group.items()}
 def lookup(b):
  n=isbn(b['isbn']); exact=next((w for w in works if n and n in ds(w.get('isbn')) and match(b,w.get('title',''),ds(w.get('author_name')))),None)
  e=editions.get('ISBN:'+n,{}) if n else {}; e=e if match(b,e.get('title',''),[a.get('name','') for a in ds(e.get('authors'))]) else {}
  w=exact; method='ISBN'
  if not w:
   title=b['title'].split(':')[0].strip(); author=b['author'].split(', ')[0]
   if author!='Author not recorded':
    out=get('/search.json',{'title':title,'author':author,'limit':6,'fields':FIELDS})
    w=next((x for x in ds(out.get('docs')) if match(b,x.get('title',''),ds(x.get('author_name')))),None);method='Title + author'
  w=w or {}
  def items(name,editionname=None):
   return list(dict.fromkeys(ds(w.get(name))+[x.get('name') for x in ds(e.get(editionname or name)) if x.get('name')]))[:60]
  m={'match':method if w else ('ISBN edition' if e else 'Unmatched'),'work':w.get('key'),'edition':e.get('key'),'editionDate':e.get('publish_date'),'firstPublished':w.get('first_publish_year'),'editionPages':e.get('number_of_pages'),'workMedianPages':w.get('number_of_pages_median'),'publisher': [x['name'] for x in ds(e.get('publishers')) if x.get('name')] or ds(w.get('publisher'))[:6],'languages':ds(w.get('language'))[:12], 'subjects':items('subject','subjects'),'people':items('subject_people'),'places':items('subject_places'),'times':items('subject_times'),'cover':e.get('cover',{}).get('large') or ('https://covers.openlibrary.org/b/id/'+str(w['cover_i'])+'-L.jpg' if w.get('cover_i') else ''),'editionCount':w.get('edition_count'),'communityRating':w.get('ratings_average'),'communityVotes':w.get('ratings_count'),'authorKeys':ds(w.get('author_key')),'authorNames':ds(w.get('author_name')),'identifiers':e.get('identifiers',{}),'checked':datetime.date.today().isoformat()}
  print(b['id'],m['match'],b['title'][:55],flush=True)
  return b['id'],m
 for key,value in parallel(lookup,active):
  if value.get('work') or value.get('edition') or key not in meta:meta[key]=value
 # checkpoint book records before author requests
 def save():
  for key,value in supplemental.items():
   if key in meta and not (meta[key].get('work') or meta[key].get('edition')):meta[key].update(value)
  OUT.write_text(json.dumps({'schema':2,'source':'Open Library','updated':datetime.date.today().isoformat(),'books':meta,'authors':authors},ensure_ascii=False,separators=(',',':')),encoding='utf-8')
 save()
 keys=list(dict.fromkeys(k for b in catalog for k in meta.get(b['id'],{}).get('authorKeys',[]) if k not in authors))
 print('Looking up',len(keys),'author profiles',flush=True)
 def author(k):
  obj=get('/authors/'+k+'.json')
  if not obj.get('name'):return k,None
  return k,{'name':obj.get('name'),'birth':obj.get('birth_date'),'death':obj.get('death_date'),'links':[{'title':l.get('title'),'url':l.get('url')} for l in ds(obj.get('links'))][:6],'photo':next((p for p in ds(obj.get('photos')) if isinstance(p,int) and p>0),None)}
 for k,value in parallel(author,keys):
  if value:authors[k]=value
 save()
 print('Done:',sum(bool(m.get('work') or m.get('edition')) for m in meta.values()),'matches,',len(authors),'authors',flush=True)
if __name__=='__main__':
 p=argparse.ArgumentParser();p.add_argument('--csv');p.add_argument('--force',action='store_true');p.add_argument('--import-only',action='store_true',help='Import CSV without requesting bibliographic metadata');args=p.parse_args()
 catalog=json.loads(DB.read_text())
 if args.csv:catalog=import_csv(args.csv,catalog)
 if not args.import_only:enrich(catalog,args.force)
