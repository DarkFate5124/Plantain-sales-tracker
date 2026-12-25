export default {build:{outDir:'../dist',emptyOutDir:true},server:{proxy:{'/api':'http://localhost:3000','/login':'http://localhost:3000','/logout':'http://localhost:3000'}}};
