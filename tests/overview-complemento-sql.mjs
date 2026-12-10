import {PGlite} from '../../_tmp/producao-formula-testenv/node_modules/@electric-sql/pglite/dist/index.js';
import fs from 'node:fs';
import assert from 'node:assert/strict';
const source=fs.readFileSync(new URL('../backend/bi_generic/mapa_calor_complemento.py',import.meta.url),'utf8');
let n=0;const sql=source.split('QUERY = """')[1].split('"""')[0].replace(/%s/g,()=>`$${++n}`);
const db=new PGlite();
try{
 await db.exec(`CREATE SCHEMA logistica_html;CREATE TABLE logistica_html.fatos_atual(fonte text,data date,unidade text,oc text,frete_total numeric,frete numeric DEFAULT 0);
 INSERT INTO logistica_html.fatos_atual VALUES
 ('cargas','2026-11-02','10','A',0),('cargas','2026-11-02','10','A',0),
 ('cargas','2026-11-03','10','A',0),('cargas','2026-11-02','111','A',0),
 ('cargas','2026-11-03','10','B',0),('cargas','2026-11-03','10','C',0),
 ('cargas','2026-11-03','10','D',0),('cargas','2026-11-03','10','',0),
 ('cargas','2026-12-01','10','X',0),
 ('diferenca_frete','2026-11-02','10','A',10),
 ('diferenca_frete','2026-11-02','10','A',20),
 ('diferenca_frete','2026-11-03','10','B',5),
 ('diferenca_frete','2026-11-03','10','B',-5),
 ('diferenca_frete','2026-11-03','10','C',-1),
 ('diferenca_frete','2026-11-03','10','ORPHAN',50);
 INSERT INTO logistica_html.fatos_atual VALUES
 ('diferenca_frete','2026-11-02','10','A',-100,10),
 ('diferenca_frete','2026-11-02','111','A',0,15),
 ('ocorrencias','2026-11-03','10','D',100,100);`);
 const query=async(mode,start='2026-11-01',end='2026-11-30')=>(await db.query(sql,[mode,start,end,mode,start,end])).rows;
 const month=await query('month');assert.equal(month.length,1);assert.equal(Number(month[0].total_ocs),5);assert.equal(Number(month[0].ocs_com_complemento),3);
 const week=await query('week');assert.equal(Number(week[0].total_ocs),5);assert.equal(Number(week[0].ocs_com_complemento),3);
 const days=await query('day');assert.deepEqual(days.map(r=>[Number(r.total_ocs),Number(r.ocs_com_complemento)]),[[2,2],[4,1]]);
 assert.equal((await query('day','2026-11-02','2026-11-02')).length,1);
 assert.equal((await query('month','2026-10-01','2026-10-31')).length,0);
 await db.exec(`TRUNCATE logistica_html.fatos_atual;
 INSERT INTO logistica_html.fatos_atual(fonte,data,unidade,oc,frete_total,frete) SELECT 'cargas','2026-11-02','10',n::text,0,0 FROM generate_series(1,100)n;
 INSERT INTO logistica_html.fatos_atual(fonte,data,unidade,oc,frete_total,frete) SELECT 'diferenca_frete','2026-11-02','10',n::text,CASE WHEN n%2=0 THEN 10 ELSE 0 END,CASE WHEN n%2=1 THEN 10 ELSE 0 END FROM generate_series(1,10)n;
 INSERT INTO logistica_html.fatos_atual VALUES('diferenca_frete','2026-11-02','10','1',10,10),('diferenca_frete','2026-11-02','10','1',-999,-999),('ocorrencias','2026-11-02','10','11',500,500);`);
 const example=(await query('month'))[0];assert.equal(Number(example.total_ocs),100);assert.equal(Number(example.ocs_com_complemento),10);assert.equal(Number(example.ocs_com_complemento)/Number(example.total_ocs)*100,10);
 console.log('PASS: positive occupation OR complement, each unit+OC once, no cancellation by negatives, daily/monthly/weekly, excludes occurrence/diaria source and orphans. 100/10 synthetic example = 10%.');
}finally{await db.close();}
