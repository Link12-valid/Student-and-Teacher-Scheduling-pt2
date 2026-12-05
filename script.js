(function(){
  var DAYS=["Monday","Tuesday","Wednesday","Thursday","Friday"];
  var LABS=["Lab 1","Lab 2","Lab 3","Lab 4"];
  var TIMES=[];for(var h=8;h<=17;h++)TIMES.push(pad(h)+":00");
  function pad(n){return (n<10?"0":"")+n}
  function endOf(t){return pad(parseInt(t,10)+1)+":00"}

  var KEY="lab-scheduler-v1", entries=[], day=DAYS[0], lastDeleted=null;
  try{var s=localStorage.getItem(KEY);if(s)entries=JSON.parse(s)}catch(e){}
  if(!entries.length)entries=[
    {id:uid(),day:"Monday",lab:"Lab 1",time:"09:00",teacher:"Ms. Tan",cls:"Physics 5A"},
    {id:uid(),day:"Monday",lab:"Lab 2",time:"10:00",teacher:"Mr. Lim",cls:"Chemistry 4B"},
    {id:uid(),day:"Monday",lab:"Lab 3",time:"13:00",teacher:"Dr. Aziz",cls:"Biology 3C"}
  ];

  var $=function(id){return document.getElementById(id)};
  var msg=$("msg");

  function uid(){return Math.random().toString(36).slice(2,10)}
  function save(){try{localStorage.setItem(KEY,JSON.stringify(entries))}catch(e){}}
  function hue(str){var n=0;for(var i=0;i<str.length;i++)n=(n*31+str.charCodeAt(i))%360;return n}
  function say(t,ok,undo){
    msg.className="msg"+(ok?" ok":"");msg.textContent=t;
    if(undo){var b=document.createElement("button");b.type="button";b.textContent="Undo";b.onclick=undo;msg.appendChild(b)}
  }

  function fill(sel,arr){arr.forEach(function(v){var o=document.createElement("option");o.value=o.textContent=v;sel.appendChild(o)})}
  fill($("day"),DAYS);fill($("lab"),LABS);fill($("time"),TIMES);

  // Returns an error string if the entry can't go there, otherwise "".
  function conflict(e,ignoreId){
    for(var i=0;i<entries.length;i++){
      var o=entries[i];
      if(o.id===ignoreId||o.day!==e.day||o.time!==e.time)continue;
      if(o.lab===e.lab)return e.lab+" is already booked on "+e.day+" at "+e.time+".";
      if(o.teacher.toLowerCase()===e.teacher.toLowerCase())return e.teacher+" is already teaching in "+o.lab+" at "+e.time+".";
    }
    return "";
  }

  $("f").addEventListener("submit",function(ev){
    ev.preventDefault();
    var e={id:uid(),day:$("day").value,lab:$("lab").value,time:$("time").value,
      teacher:$("teacher").value.trim(),cls:$("cls").value.trim()};
    if(!e.teacher||!e.cls)return;
    var err=conflict(e);
    if(err){say(err,false);return}
    entries.push(e);save();
    day=e.day;render();
    say("Added "+e.cls+" in "+e.lab+" on "+e.day+" at "+e.time+".",true);
    $("teacher").value="";$("cls").value="";
  });

  function render(){
    var tabs=$("tabs");tabs.innerHTML="";
    DAYS.forEach(function(d){
      var b=document.createElement("button");
      b.className="tab";b.type="button";b.textContent=d;b.setAttribute("role","tab");
      b.setAttribute("aria-selected",d===day);
      b.onclick=function(){day=d;$("day").value=d;render()};
      tabs.appendChild(b);
    });

    var g=$("grid");g.innerHTML="";
    var c=document.createElement("div");c.className="head";g.appendChild(c);
    LABS.forEach(function(l){var h=document.createElement("div");h.className="head";h.textContent=l;g.appendChild(h)});

    TIMES.forEach(function(t){
      var tl=document.createElement("div");tl.className="time";tl.textContent=t+"–"+endOf(t);g.appendChild(tl);
      LABS.forEach(function(l){
        var cell=document.createElement("div");
        cell.className="cell";cell.dataset.lab=l;cell.dataset.time=t;
        var e=entries.filter(function(x){return x.day===day&&x.lab===l&&x.time===t})[0];
        if(e)cell.appendChild(card(e));
        cell.addEventListener("click",function(ev){
          if(ev.target.closest(".entry"))return;
          $("day").value=day;$("lab").value=l;$("time").value=t;$("teacher").focus();
        });
        cell.addEventListener("dragover",function(ev){ev.preventDefault();cell.classList.add("over")});
        cell.addEventListener("dragleave",function(){cell.classList.remove("over")});
        cell.addEventListener("drop",function(ev){
          ev.preventDefault();cell.classList.remove("over");
          var id=ev.dataTransfer.getData("text/plain");
          move(id,l,t);
        });
        g.appendChild(cell);
      });
    });
  }

  function card(e){
    var d=document.createElement("div");
    d.className="entry";d.draggable=true;d.style.setProperty("--h",hue(e.cls));
    var b=document.createElement("b");b.textContent=e.cls;
    var s=document.createElement("span");s.textContent=e.teacher;
    var x=document.createElement("button");
    x.className="del";x.type="button";x.textContent="×";
    x.setAttribute("aria-label","Delete "+e.cls+" at "+e.time);
    x.onclick=function(){
      entries=entries.filter(function(o){return o.id!==e.id});
      lastDeleted=e;save();render();
      say("Deleted "+e.cls+".",true,function(){
        if(lastDeleted&&!conflict(lastDeleted)){entries.push(lastDeleted);save();render();say("Restored "+lastDeleted.cls+".",true);lastDeleted=null}
        else say("Can’t restore: that slot is taken now.",false);
      });
    };
    d.append(b,s,x);
    d.addEventListener("dragstart",function(ev){
      ev.dataTransfer.setData("text/plain",e.id);ev.dataTransfer.effectAllowed="move";
      setTimeout(function(){d.classList.add("dragging")},0);
    });
    d.addEventListener("dragend",function(){d.classList.remove("dragging")});
    return d;
  }

  function move(id,lab,time){
    var e=entries.filter(function(o){return o.id===id})[0];
    if(!e||(e.lab===lab&&e.time===time))return;
    var next={id:e.id,day:e.day,lab:lab,time:time,teacher:e.teacher,cls:e.cls};
    var err=conflict(next,e.id);
    if(err){say(err,false);return}
    e.lab=lab;e.time=time;save();render();
    say("Moved "+e.cls+" to "+lab+" at "+time+".",true);
  }

  render();
})();
