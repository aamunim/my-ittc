{{-- A paper with the teacher's marks on it. --}}
<div data-mark="{{ $pins ?? json_encode($paper->pins ?? []) }}">@include('learn.parts.paper')</div>
@pushOnce('scripts', 'mark')<script src="{{ asset('js/learn-mark.js') }}?v={{ filemtime(public_path('js/learn-mark.js')) }}" type="module"></script>@endPushOnce
