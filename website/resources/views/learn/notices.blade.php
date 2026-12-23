@extends('learn.layout')
@section('title', __('What is new'))
@section('content')
    <h1>{{ __('What is new') }}</h1>
    <div class="gap">@if ($notices->isEmpty())<p class="none"><x-icon name="bell"/>{{ __('Nothing new.') }}</p>@else<ul class="ls">@foreach ($notices as $n)<li @class(['new' => ! $n->read_at])><a href="{{ $n->url() }}"><span class="ico {{ $n->read_at ? '' : 'b' }}"><x-icon :name="$n->icon()"/></span><span class="grow"><b>{{ $n->words() }}</b><small>{{ App\Support\Local::shortDate($n->created_at) }}, {{ App\Support\Local::digits($n->created_at->format('g:i A')) }}</small></span></a></li>@endforeach</ul>{{ $notices->links('parts.pages') }}@endif</div>
@endsection
