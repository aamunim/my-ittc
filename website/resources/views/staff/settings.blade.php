@extends('staff.layout')
@section('title', 'সেটিং')
@section('content')
    <h1>সেটিং</h1>
    @include('staff.languages')
    <form method="post" action="{{ route('staff.settings') }}" enctype="multipart/form-data" data-guard>
        @csrf @method('PUT')
        @foreach ($groups as $group => $fields)
            <fieldset>
                <legend>{{ $group }}</legend>
                @foreach ($fields as $name => [$label, $type])
                    @if ($site->isPair($name))
                        <div class="pair">
                            @include('staff.field', ['name' => "{$name}_en", 'label' => $label, 'type' => $type, 'value' => $site->own("{$name}_en"), 'language' => 'ইংরেজি'])
                            @include('staff.field', ['name' => $name, 'label' => $label, 'type' => $type, 'value' => $site->own($name), 'language' => 'বাংলা'])
                        </div>
                    @else
                        @include('staff.field', ['name' => $name, 'label' => $label, 'type' => $type, 'value' => $site->own($name)])
                    @endif
                @endforeach
            </fieldset>
        @endforeach
        <div class="save"><button class="btn">সেভ করুন</button></div>
    </form>
@endsection
