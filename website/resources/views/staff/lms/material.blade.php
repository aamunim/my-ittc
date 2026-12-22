@extends('staff.layout')
@section('title', $material->exists ? $material->t('title') : 'নতুন ম্যাটেরিয়াল')
@php $place = old('place', $material->subject_id ? "$material->subject_id:$material->lesson_id" : ''); @endphp
@section('content')
    <p class="crumb"><a href="{{ route('staff.lms.materials') }}">কোর্স ম্যাটেরিয়াল</a></p>
    <h1>{{ $material->exists ? $material->t('title') : 'নতুন ম্যাটেরিয়াল' }}</h1>
    <form method="post" action="{{ route('staff.lms.material', array_filter([$material->id])) }}" enctype="multipart/form-data" data-guard>
        @csrf
        <fieldset>
            <label class="fld"><span>কোথায় দেখাবে</span>
                <select name="place" required>
                    <option value="">বেছে দিন</option>
                    @foreach ($subjects as $s)
                        <optgroup label="{{ $s->t('name') }}">
                            <option value="{{ $s->id }}:" @selected($place === "$s->id:")>পুরো বিষয়ের জন্য</option>
                            @foreach ($s->lessons as $l)<option value="{{ $s->id }}:{{ $l->id }}" @selected($place === "$s->id:$l->id")>{{ $l->t('title') }}</option>@endforeach
                        </optgroup>
                    @endforeach
                </select></label>
            @include('learn.parts.material-form')
        </fieldset>
        <div class="save"><button class="btn">সেভ করুন</button>@if ($f = $material->file ?? $material->source)<a href="{{ route('staff.lms.file', $f) }}" target="_blank" rel="noopener">এখনকার ফাইল দেখুন</a>@endif</div>
    </form>
    @if ($material->exists)<form method="post" action="{{ route('staff.lms.material.delete', $material) }}" data-ask="{{ $material->t('title') }}: মুছবেন? ফাইলটাও মুছে যাবে।">@csrf @method('DELETE')<button class="link">ম্যাটেরিয়ালটা মুছুন</button></form>@endif
@endsection
