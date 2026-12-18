(function(global){
  'use strict';

  function createTodayControllerState(){
    let searchQuery = '';
    let categoryFilter = 'all';
    let dateOffset = 0;
    let filtersOpen = false;
    let carouselSlotKey = null;
    let archivedSectionVisible = false;

    return Object.freeze({
      get searchQuery(){ return searchQuery; },
      set searchQuery(value){
        searchQuery = typeof value === 'string' ? value : '';
      },
      get categoryFilter(){ return categoryFilter; },
      set categoryFilter(value){
        categoryFilter = typeof value === 'string' && value ? value : 'all';
      },
      get dateOffset(){ return dateOffset; },
      get filtersOpen(){ return filtersOpen; },
      get carouselSlotKey(){ return carouselSlotKey; },
      get archivedSectionVisible(){ return archivedSectionVisible; },

      moveToPreviousDay(){
        dateOffset -= 1;
        carouselSlotKey = null;
        return dateOffset;
      },
      moveToNextDay(){
        if (dateOffset >= 0) return false;
        dateOffset += 1;
        carouselSlotKey = null;
        return true;
      },
      toggleFilters(){
        filtersOpen = !filtersOpen;
        return filtersOpen;
      },
      openFilters(){
        filtersOpen = true;
        return filtersOpen;
      },
      clearFilters(){
        searchQuery = '';
        categoryFilter = 'all';
        filtersOpen = true;
      },
      setCarouselSlotKey(value){
        carouselSlotKey = typeof value === 'string' && value ? value : null;
        return carouselSlotKey;
      },
      resetCarouselSlot(){
        carouselSlotKey = null;
      },
      showArchivedSection(){
        archivedSectionVisible = true;
        return archivedSectionVisible;
      },
      hideArchivedSection(){
        archivedSectionVisible = false;
        return archivedSectionVisible;
      }
    });
  }

  global.TodayControllerState = Object.freeze({
    create:createTodayControllerState
  });
})(typeof window !== 'undefined' ? window : globalThis);
