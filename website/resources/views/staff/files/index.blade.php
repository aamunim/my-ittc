@extends('staff.layout')
@section('title', 'ফাইলের লাইব্রেরি')
@php use App\Support\{Local, Media}; @endphp
@section('content')
    <div class="title">
        <h1>ফাইলের লাইব্রেরি</h1>
        <label class="btn upload"><x-icon name="plus"/>ছবি বা PDF তুলুন
            <input type="file" multiple accept="image/jpeg,image/png,image/webp,application/pdf" data-photos="{{ route('staff.upload') }}">
        </label>
    </div>
    <p class="lead" data-progress role="status">{{ Local::digits($count) }}টা ফাইল, {{ Local::size($size) }}। অব্যবহৃত {{ Local::size($unused) }}।</p>
    <div class="bar">
        <nav class="tabs" aria-label="কোনগুলো দেখাবে">
            @foreach ($shows as $key => $label)<a href="{{ route('staff.files', array_filter(['show' => $key])) }}" @if ($show === $key) aria-current="true" @endif>{{ $label }}</a>@endforeach
        </nav>
        <form class="find" action="{{ route('staff.files') }}" role="search">
            @if ($show)<input type="hidden" name="show" value="{{ $show }}">@endif
            <input type="search" name="q" value="{{ $words }}" placeholder="ফাইলের নাম বা যেখানে আছে" aria-label="খুঁজুন" maxlength="80">
        </form>
    </div>
    @if ($files->isEmpty())
        <p>{{ $words !== '' || $show !== '' ? 'এমন কোনো ফাইল নেই।' : 'এখনো কোনো ফাইল তোলা হয়নি।' }}</p>
    @else
        <form id="bulk" method="post" action="{{ route('staff.files') }}">@csrf @method('DELETE')</form>
        @if ($show === 'unused')<label class="check all"><input type="checkbox" data-all autocomplete="off"> এই পাতার সব বাছুন</label>@endif
        <ul class="files">
            @foreach ($files as $f)
                @php $name = $f['name'] ?? ($f['type'] === 'pdf' ? 'নামহীন PDF' : 'নামহীন ছবি'); @endphp
                <li class="box">
                    <a class="face" href="{{ Media::url($f['path']) }}" target="_blank" rel="noopener">@if ($f['type'] === 'image')<img src="{{ Media::url($f['path']) }}" alt="" loading="lazy">@else<span>PDF</span>@endif<span class="sr">{{ $name }} খুলুন</span></a>
                    <div>
                        <b title="{{ $name }}">{{ $name }}</b>
                        <small>{{ Local::size($f['size']) }}, {{ Local::date(Carbon\Carbon::createFromTimestamp($f['time'], config('app.timezone'))) }}</small>
                        @forelse (array_slice($f['uses'], 0, 3) as [$what, $url])
                            <a class="use" href="{{ $url }}">{{ $what }}</a>
                        @empty
                            <label class="check"><input type="checkbox" form="bulk" name="paths[]" value="{{ $f['path'] }}" aria-label="{{ $name }}: মোছার জন্য বাছুন" autocomplete="off"> কোথাও ব্যবহার হয়নি</label>
                        @endforelse
                        @if (count($f['uses']) > 3)<small>আরও {{ Local::digits(count($f['uses']) - 3) }} জায়গায়</small>@endif
                    </div>
                </li>
            @endforeach
        </ul>
        <div class="bulk" hidden>
            <b></b>
            <button class="btn small" form="bulk" data-confirm="বাছাই করা ফাইলগুলো একেবারে মুছে ফেলবেন? এগুলো ট্র্যাশে যায় না, আর ফেরানো যাবে না।">একেবারে মুছুন</button>
        </div>
        {{ $files->links('parts.pages') }}
    @endif
@endsection
