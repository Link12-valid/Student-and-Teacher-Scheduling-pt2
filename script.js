(function(){
  var DAYS=["Mo","Tu","We","Th","Fr"];
  var DAYNAMES=["Monday","Tuesday","Wednesday","Thursday","Friday"];
  var LABS=["Lab 1","Lab 2","Lab 3","Lab 4"];
  // Periods 1-15, in the standard SMK layout (breaks sit after 4 and 11).
  var T=[["7:00","7:30"],["7:30","8:00"],["8:00","8:30"],["8:30","9:00"],
         ["9:20","9:50"],["9:50","10:20"],["10:20","10:50"],["10:50","11:20"],["11:20","11:50"],["11:50","12:20"],["12:20","12:50"],
         ["13:10","13:40"],["13:40","14:10"],["14:10","14:40"],["14:40","15:10"]];

  var KEY="lab-timetable-v2", entries=[], lab=LABS[0], lastDeleted=null;
  try{var s=localStorage.getItem(KEY);if(s)entries=JSON.parse(s)}catch(e){}
  if(!entries.length)entries=[
    {id:uid(),lab:"Lab 1",day:0,start:2,len:2,teacher:"Ms. Tan",cls:"Physics 5A"},
    {id:uid(),lab:"Lab 1",day:0,start:5,len:3,teacher:"Mr. Lim",cls:"Chemistry 4B"},
    {id:uid(),lab:"Lab 1",day:1,start:8,len:2,teacher:"Dr. Aziz",cls:"Biology 3C"},
    {id:uid(),lab:"Lab 2",day:2,start:3,len:2,teacher:"Ms. Tan",cls:"Physics 5B"}
  ];

  var $=function(id){return document.getElementById(id)}, msg=$("msg");
  function uid(){return Math.random().toString(36).slice(2,10)}
  function save(){try{localStorage.setItem(KEY,JSON.stringify(entries))}catch(e){}}
  function col(p){return p<=4?p+1:(p<=11?p+2:p+3)}      // grid column of a period
  function seg(p){return p<=4?0:(p<=11?1:2)}            // which block between breaks
  function say(t,ok,undo){
    msg.className="msg"+(ok?" ok":"");msg.textContent=t;
    if(undo){var b=document.createElement("button");b.type="button";b.textContent="Undo";b.onclick=undo;msg.appendChild(b)}
  }
  function opt(sel,val,text){var o=document.createElement("option");o.value=val;o.textContent=text;sel.appendChild(o)}

  LABS.forEach(function(l){opt($("lab"),l,l)});
  DAYNAMES.forEach(function(d,i){opt($("day"),i,d)});
  T.forEach(function(t,i){opt($("start"),i+1,"Period "+(i+1)+" ("+t[0]+")")});
  [1,2,3,4].forEach(function(n){opt($("len"),n,n+(n===1?" period":" periods"))});

  function conflict(e,ignoreId){
    var end=e.start+e.len-1;
    if(e.start<1||end>15||seg(e.start)!==seg(end))
      return "A session must fit inside one block: periods 1–4, 5–11 or 12–15 (it can’t run through a break).";
    for(var i=0;i<entries.length;i++){
      var o=entries[i];
      if(o.id===ignoreId||o.day!==e.day)continue;
      if(e.start>o.start+o.len-1||o.start>end)continue;   // no overlap
      if(o.lab===e.lab)return e.lab+" is already booked on "+DAYNAMES[e.day]+" in that period.";
      if(o.teacher.toLowerCase()===e.teacher.toLowerCase())return e.teacher+" is already teaching in "+o.lab+" at that time.";
    }
    return "";
  }

  $("f").addEventListener("submit",function(ev){
    ev.preventDefault();
    var e={id:uid(),lab:$("lab").value,day:+$("day").value,start:+$("start").value,len:+$("len").value,
           teacher:$("teacher").value.trim(),cls:$("cls").value.trim()};
    if(!e.teacher||!e.cls)return;
    var err=conflict(e);
    if(err){say(err,false);return}
    entries.push(e);save();lab=e.lab;render();
    say("Added "+e.cls+" to "+e.lab+", "+DAYNAMES[e.day]+", period "+e.start+".",true);
    $("teacher").value="";$("cls").value="";
  });

  function el(tag,cls,text){var d=document.createElement(tag);if(cls)d.className=cls;if(text!=null)d.textContent=text;return d}
  function place(d,row,c,span){d.style.gridRow=row;d.style.gridColumn=c+(span?" / span "+span:"")}

  function render(){
    $("title").textContent=lab;
    var tabs=$("tabs");tabs.innerHTML="";
    LABS.forEach(function(l){
      var b=el("button","tab",l);b.type="button";b.setAttribute("aria-selected",l===lab);
      b.onclick=function(){lab=l;$("lab").value=l;render()};
      tabs.appendChild(b);
    });

    var g=$("grid");g.innerHTML="";
    var c=el("div","hc");place(c,1,1);g.appendChild(c);
    T.forEach(function(t,i){
      var h=el("div","hc");place(h,1,col(i+1));
      h.appendChild(el("div",null,t[0]));h.appendChild(el("div",null,t[1]));h.appendChild(el("b",null,i+1));
      g.appendChild(h);
    });
    [6,14].forEach(function(cn){
      var h=el("div","hc rh");place(h,1,cn);h.appendChild(el("b",null,"REHAT"));g.appendChild(h);
      var r=el("div","rehat","REHAT");r.style.gridColumn=cn;g.appendChild(r);
    });

    DAYS.forEach(function(dn,di){
      var dl=el("div","dl",dn);place(dl,2+di,1);g.appendChild(dl);
      for(var p=1;p<=15;p++)(function(p){
        var cell=el("div","cell");place(cell,2+di,col(p));
        cell.onclick=function(){
          $("lab").value=lab;$("day").value=di;$("start").value=p;$("teacher").focus();
        };
        cell.addEventListener("dragover",function(ev){ev.preventDefault();cell.classList.add("over")});
        cell.addEventListener("dragleave",function(){cell.classList.remove("over")});
        cell.addEventListener("drop",function(ev){
          ev.preventDefault();cell.classList.remove("over");
          move(ev.dataTransfer.getData("text/plain"),di,p);
        });
        g.appendChild(cell);
      })(p);
    });

    entries.filter(function(e){return e.lab===lab}).forEach(function(e){g.appendChild(card(e))});
  }

  function card(e){
    var d=el("div","entry");d.draggable=true;d.dataset.len=Math.min(e.len,3);
    place(d,2+e.day,col(e.start),e.len);
    d.appendChild(el("div","cls",e.cls));
    d.appendChild(el("div","tch",e.teacher));
    var x=el("button","del","×");x.type="button";
    x.setAttribute("aria-label","Delete "+e.cls);
    x.onclick=function(ev){
      ev.stopPropagation();
      entries=entries.filter(function(o){return o.id!==e.id});
      lastDeleted=e;save();render();
      say("Deleted "+e.cls+".",true,funct
